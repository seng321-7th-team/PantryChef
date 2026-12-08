import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { AuditService } from '../../src/audit/audit.service';
import { insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

describeWithDatabase('AuditService on PostgreSQL', () => {
  jest.setTimeout(60_000);

  const audit = new AuditService();
  let database: TestDatabase;
  let actorId: string;

  beforeAll(async () => {
    database = await createTestDatabase('audit');
    actorId = await insertUser(database.db);
  });

  afterAll(async () => {
    await database.destroy();
  });

  async function entry(id: string) {
    return database.db.selectFrom('audit_logs').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
  }

  it('saves a late cancellation with its previous status, reason and the transaction time', async () => {
    const orderId = randomUUID();

    const { id, now } = await database.db.transaction().execute(async (tx) => {
      const recorded = await audit.record(tx, {
        action: 'ORDER_LATE_CANCELLED',
        entityType: 'ORDER',
        entityId: orderId,
        actorId,
        previousStatus: 'PREPARING',
        reason: 'Customer left',
      });
      const { rows } = await sql<{ now: Date }>`select now() as now`.execute(tx);
      return { id: recorded, now: rows[0].now };
    });

    expect(await entry(id)).toEqual({
      id,
      action: 'ORDER_LATE_CANCELLED',
      actor_id: actorId,
      entity_type: 'ORDER',
      entity_id: orderId,
      previous_status: 'PREPARING',
      reason: 'Customer left',
      details: {},
      occurred_at: now,
    });
  });

  it('stores null for a missing reason and previous status, and keeps detail keys as given', async () => {
    const menuItemId = randomUUID();

    const id = await database.db.transaction().execute((tx) =>
      audit.record(tx, {
        action: 'RECIPE_UPDATED',
        entityType: 'MENU_ITEM',
        entityId: menuItemId,
        actorId,
        details: { previousVersion: 1, version: 2, lines: [{ ingredientId: 'x', quantity: '0.5' }] },
      }),
    );

    expect(await entry(id)).toMatchObject({
      previous_status: null,
      reason: null,
      details: { previousVersion: 1, version: 2, lines: [{ ingredientId: 'x', quantity: '0.5' }] },
    });
  });

  it('stores the adjustment reason of a stock adjustment', async () => {
    const id = await database.db.transaction().execute((tx) =>
      audit.record(tx, {
        action: 'STOCK_ADJUSTED',
        entityType: 'INGREDIENT',
        entityId: randomUUID(),
        actorId,
        reason: 'INITIAL_STOCK',
        details: { quantityDelta: '500' },
      }),
    );

    expect(await entry(id)).toMatchObject({ reason: 'INITIAL_STOCK', details: { quantityDelta: '500' } });
  });

  it('is rolled back together with the business write of the caller transaction', async () => {
    const { id: entityId } = await database.db
      .insertInto('ingredients')
      .values({ name: 'Rollback test flour', unit: 'g', low_stock_threshold: '100' })
      .returning('id')
      .executeTakeFirstOrThrow();

    await expect(
      database.db.transaction().execute(async (tx) => {
        await tx.updateTable('ingredients').set({ active: false }).where('id', '=', entityId).execute();
        await audit.record(tx, { action: 'INGREDIENT_DEACTIVATED', entityType: 'INGREDIENT', entityId, actorId });
        throw new Error('the operation failed after the audit entry');
      }),
    ).rejects.toThrow('the operation failed after the audit entry');

    const ingredient = await database.db.selectFrom('ingredients').select('active').where('id', '=', entityId).executeTakeFirstOrThrow();
    expect(ingredient.active).toBe(true);
    const rows = await database.db.selectFrom('audit_logs').select('id').where('entity_id', '=', entityId).execute();
    expect(rows).toEqual([]);
  });

  it('lets a database error reach the caller', async () => {
    const entityId = randomUUID();

    // An unknown actor breaks the foreign key to users.
    await expect(
      database.db.transaction().execute((tx) =>
        audit.record(tx, { action: 'INGREDIENT_REACTIVATED', entityType: 'INGREDIENT', entityId, actorId: randomUUID() }),
      ),
    ).rejects.toMatchObject({ code: '23503' });

    const rows = await database.db.selectFrom('audit_logs').select('id').where('entity_id', '=', entityId).execute();
    expect(rows).toEqual([]);
  });
});
