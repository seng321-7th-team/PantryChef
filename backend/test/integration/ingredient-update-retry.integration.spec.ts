import { sql, type Transaction } from 'kysely';
import { AuditService } from '../../src/audit/audit.service';
import { IngredientsService } from '../../src/catalog/ingredients/ingredients.service';
import type { StockRecords } from '../../src/catalog/ingredients/stock-records';
import { DatabaseService } from '../../src/database/database.service';
import type { Database } from '../../src/database/database.types';
import { InventoryService } from '../../src/inventory/inventory.service';
import { insertIngredient, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

// The real InventoryService and AuditService on PostgreSQL. A second transaction changes the unit
// while holding the row lock, so the update's first attempt misses behind it; the test then checks
// that the next attempt starts without the ingredient row lock (#174 review, #140 lock order).
describeWithDatabase('IngredientsService update retry on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase('ingredient_update_retry');
  });

  afterAll(() => database?.destroy());

  /** True when another connection can lock the ingredient row at once (`FOR UPDATE NOWAIT`). */
  async function rowIsFree(ingredientId: string): Promise<boolean> {
    try {
      await sql`select id from ingredients where id = ${ingredientId} for update nowait`.execute(database.db);
      return true;
    } catch (error) {
      if ((error as { code?: unknown }).code === '55P03') return false;
      throw error;
    }
  }

  async function waitUntilBlocked(pid: number) {
    for (let i = 0; i < 200; i += 1) {
      const { rows } = await sql<{ blocked: boolean }>`select cardinality(pg_blocking_pids(${pid}::int)) > 0 as blocked`.execute(
        database.db,
      );
      if (rows[0]?.blocked) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('the update never waited for the other transaction');
  }

  it('releases the row lock of a missed update before the next attempt locks the stock row', async () => {
    const ingredientId = await insertIngredient(database.db, { unit: 'g' });
    const actorId = await insertUser(database.db, 'MANAGER');
    const db = new DatabaseService(database.db);
    const audit = new AuditService();
    const inventory = new InventoryService(db, audit);

    const otherLocked = deferred();
    const otherCommit = deferred();
    let other: Promise<void> | undefined;
    let freeAtSecondAttempt: boolean | undefined;
    let calls = 0;

    const stockRecords: StockRecords = {
      createStockRecord: (tx, id) => inventory.createStockRecord(tx, id),
      isStockInUse: async (tx: Transaction<Database>, id: string) => {
        calls += 1;
        if (calls === 1) {
          // Another transaction changes the unit and holds the row until this update waits for it.
          other = database.db.transaction().execute(async (trx) => {
            await trx.updateTable('ingredients').set({ unit: 'piece' }).where('id', '=', id).execute();
            otherLocked.resolve();
            await otherCommit.promise;
          });
          await otherLocked.promise;
          const { rows } = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(tx);
          void waitUntilBlocked(rows[0].pid).then(otherCommit.resolve);
        } else if (calls === 2) {
          // The first attempt's UPDATE re-checked the committed row and missed; its lock must be gone.
          freeAtSecondAttempt = await rowIsFree(id);
        }
        return inventory.isStockInUse(tx, id);
      },
    };
    const service = new IngredientsService(db, stockRecords, audit);

    const updated = await service.updateIngredient(ingredientId, { name: 'Retry flour', unit: 'ml', lowStockThreshold: 0, active: true }, actorId);
    await other;

    expect(updated).toMatchObject({ id: ingredientId, unit: 'ml' });
    expect(calls).toBe(2);
    expect(freeAtSecondAttempt).toBe(true);
  });
});
