import { randomUUID } from 'node:crypto';
import { AuditService } from '../../src/audit/audit.service';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { insertIngredient, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

async function problemOf(call: Promise<unknown>): Promise<ProblemDetails> {
  try {
    await call;
  } catch (error) {
    if (error instanceof ProblemException) {
      return error.toProblem();
    }
    throw error;
  }
  throw new Error('expected a ProblemException');
}

describeWithDatabase('InventoryService on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let inventory: InventoryService;
  let manager: string;

  beforeAll(async () => {
    database = await createTestDatabase('inventory');
    inventory = new InventoryService(new DatabaseService(database.db), new AuditService());
    manager = await insertUser(database.db, 'MANAGER');
  });

  afterAll(async () => {
    await database.destroy();
  });

  function stockOf(ingredientId: string) {
    return database.db
      .selectFrom('inventory')
      .select(['on_hand', 'reserved', 'available'])
      .where('ingredient_id', '=', ingredientId)
      .executeTakeFirstOrThrow();
  }

  function movementsOf(ingredientId: string) {
    return database.db.selectFrom('stock_movements').selectAll().where('ingredient_id', '=', ingredientId).execute();
  }

  function auditOf(ingredientId: string) {
    return database.db.selectFrom('audit_logs').selectAll().where('entity_id', '=', ingredientId).execute();
  }

  describe('adjustStock', () => {
    it('adds opening stock with an ADJUSTMENT movement and a STOCK_ADJUSTED audit entry', async () => {
      const ingredientId = await insertIngredient(database.db, { name: 'Opening Milk', unit: 'ml' });

      const movement = await inventory.adjustStock(
        { ingredientId, quantityDelta: 5000, reason: 'INITIAL_STOCK', note: 'Opening stock count' },
        manager,
      );

      expect(movement).toEqual({
        id: expect.any(String),
        ingredientId,
        ingredientName: 'Opening Milk',
        unit: 'ml',
        type: 'ADJUSTMENT',
        quantity: 5000,
        onHandAfter: 5000,
        reservedAfter: 0,
        reason: 'INITIAL_STOCK',
        note: 'Opening stock count',
        performedBy: { id: manager, username: expect.any(String), fullName: expect.any(String) },
        createdAt: expect.stringMatching(ISO_TIME),
      });
      expect(await stockOf(ingredientId)).toEqual({ on_hand: '5000', reserved: '0', available: '5000' });
      expect(await movementsOf(ingredientId)).toEqual([
        expect.objectContaining({ id: movement.id, type: 'ADJUSTMENT', order_id: null, reservation_id: null }),
      ]);
      expect(await auditOf(ingredientId)).toEqual([
        expect.objectContaining({
          action: 'STOCK_ADJUSTED',
          entity_type: 'INGREDIENT',
          actor_id: manager,
          reason: 'INITIAL_STOCK',
          details: {
            movementId: movement.id,
            quantityDelta: '5000',
            onHandBefore: '0',
            onHandAfter: '5000',
            note: 'Opening stock count',
          },
        }),
      ]);
    });

    it('keeps decimals exact and leaves out an empty note', async () => {
      const ingredientId = await insertIngredient(database.db, { onHand: '0.3' });

      const movement = await inventory.adjustStock({ ingredientId, quantityDelta: -0.1, reason: 'WASTE' }, manager);

      expect(movement).toMatchObject({ quantity: -0.1, onHandAfter: 0.2 });
      expect(movement).not.toHaveProperty('note');
      expect((await stockOf(ingredientId)).on_hand).toBe('0.2');
    });

    it('rejects going below the reserved amount with 409 and writes nothing', async () => {
      const ingredientId = await insertIngredient(database.db, { onHand: 10, reserved: 4 });

      await inventory.adjustStock({ ingredientId, quantityDelta: -6, reason: 'PHYSICAL_COUNT_CORRECTION' }, manager);
      const problem = await problemOf(
        inventory.adjustStock({ ingredientId, quantityDelta: -0.001, reason: 'PHYSICAL_COUNT_CORRECTION' }, manager),
      );

      expect(problem).toMatchObject({ status: 409, code: 'NEGATIVE_AVAILABLE_STOCK' });
      expect(await stockOf(ingredientId)).toEqual({ on_hand: '4', reserved: '4', available: '0' });
      expect(await movementsOf(ingredientId)).toHaveLength(1);
      expect(await auditOf(ingredientId)).toHaveLength(1);
    });

    it('accepts an ingredient ID in upper case and returns it in lower case', async () => {
      const ingredientId = await insertIngredient(database.db, { onHand: 1 });

      const movement = await inventory.adjustStock(
        { ingredientId: ingredientId.toUpperCase(), quantityDelta: 2, reason: 'OTHER' },
        manager,
      );

      expect(movement).toMatchObject({ ingredientId, onHandAfter: 3 });
      expect(await auditOf(ingredientId)).toEqual([expect.objectContaining({ action: 'STOCK_ADJUSTED' })]);
    });

    it('also adjusts an inactive ingredient', async () => {
      const ingredientId = await insertIngredient(database.db, { active: false, onHand: 2 });

      await inventory.adjustStock({ ingredientId, quantityDelta: -2, reason: 'WASTE' }, manager);

      expect((await stockOf(ingredientId)).on_hand).toBe('0');
    });

    it('returns 404 for an unknown ingredient and 422 for a zero or negative opening stock', async () => {
      const ingredientId = await insertIngredient(database.db);

      expect(
        await problemOf(inventory.adjustStock({ ingredientId: randomUUID(), quantityDelta: 1, reason: 'OTHER' }, manager)),
      ).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      expect(await problemOf(inventory.adjustStock({ ingredientId, quantityDelta: 0, reason: 'OTHER' }, manager))).toMatchObject({
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'quantityDelta', message: expect.any(String) }],
      });
      expect(
        await problemOf(inventory.adjustStock({ ingredientId, quantityDelta: -1, reason: 'INITIAL_STOCK' }, manager)),
      ).toMatchObject({ status: 422, errors: [{ field: 'quantityDelta', message: expect.stringContaining('INITIAL_STOCK') }] });
      expect(await movementsOf(ingredientId)).toEqual([]);
    });

    it('rejects a second INITIAL_STOCK with 409 and writes nothing; other reasons still work', async () => {
      const ingredientId = await insertIngredient(database.db);
      await inventory.adjustStock({ ingredientId, quantityDelta: 1000, reason: 'INITIAL_STOCK' }, manager);

      const problem = await problemOf(
        inventory.adjustStock({ ingredientId: ingredientId.toUpperCase(), quantityDelta: 500, reason: 'INITIAL_STOCK' }, manager),
      );

      expect(problem).toMatchObject({ status: 409, code: 'DUPLICATE_RESOURCE' });
      expect((await stockOf(ingredientId)).on_hand).toBe('1000');
      expect(await movementsOf(ingredientId)).toHaveLength(1);
      expect(await auditOf(ingredientId)).toHaveLength(1);

      await inventory.adjustStock({ ingredientId, quantityDelta: -100, reason: 'PHYSICAL_COUNT_CORRECTION' }, manager);
      expect((await stockOf(ingredientId)).on_hand).toBe('900');
    });

    it('records INITIAL_STOCK once when two requests arrive together', async () => {
      const ingredientId = await insertIngredient(database.db);

      const results = await Promise.allSettled([
        inventory.adjustStock({ ingredientId, quantityDelta: 1000, reason: 'INITIAL_STOCK' }, manager),
        inventory.adjustStock({ ingredientId, quantityDelta: 1000, reason: 'INITIAL_STOCK' }, manager),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      const rejected = results.find((result) => result.status === 'rejected');
      expect((rejected?.reason as ProblemException).code).toBe('DUPLICATE_RESOURCE');
      expect((await stockOf(ingredientId)).on_hand).toBe('1000');
      expect(await movementsOf(ingredientId)).toHaveLength(1);
    });

    it('runs two adjustments of the same stock one after the other', async () => {
      const ingredientId = await insertIngredient(database.db, { onHand: 10 });

      const results = await Promise.allSettled([
        inventory.adjustStock({ ingredientId, quantityDelta: -6, reason: 'WASTE' }, manager),
        inventory.adjustStock({ ingredientId, quantityDelta: -6, reason: 'WASTE' }, manager),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      const rejected = results.find((result) => result.status === 'rejected');
      expect((rejected?.reason as ProblemException).code).toBe('NEGATIVE_AVAILABLE_STOCK');
      expect((await stockOf(ingredientId)).on_hand).toBe('4');
    });
  });

  describe('helpers for other modules', () => {
    it('createStockRecord adds a zero stock row in the caller transaction', async () => {
      const ingredientId = await database.db.transaction().execute(async (tx) => {
        const row = await tx
          .insertInto('ingredients')
          .values({ name: `New ${randomUUID()}`, unit: 'ml', low_stock_threshold: 100 })
          .returning('id')
          .executeTakeFirstOrThrow();
        await inventory.createStockRecord(tx, row.id);
        return row.id;
      });

      expect(await stockOf(ingredientId)).toEqual({ on_hand: '0', reserved: '0', available: '0' });
    });

    it('createStockRecord leaves no stock row when the caller rolls back', async () => {
      const name = `Rolled back ${randomUUID()}`;
      let ingredientId = '';

      await expect(
        database.db.transaction().execute(async (tx) => {
          const row = await tx
            .insertInto('ingredients')
            .values({ name, unit: 'g', low_stock_threshold: 0 })
            .returning('id')
            .executeTakeFirstOrThrow();
          ingredientId = row.id;
          await inventory.createStockRecord(tx, row.id);
          throw new Error('caller failed after createStockRecord');
        }),
      ).rejects.toThrow('caller failed after createStockRecord');

      expect(ingredientId).not.toBe('');
      expect(await database.db.selectFrom('inventory').select('ingredient_id').where('ingredient_id', '=', ingredientId).execute()).toEqual([]);
      expect(await database.db.selectFrom('ingredients').select('id').where('name', '=', name).execute()).toEqual([]);
    });

    it('isStockInUse is true only while there is stock, and 404 without a stock row', async () => {
      const empty = await insertIngredient(database.db);
      const stocked = await insertIngredient(database.db, { onHand: '0.5', reserved: '0.5' });

      const inUse = await database.db
        .transaction()
        .execute(async (tx) => [
          await inventory.isStockInUse(tx, empty),
          await inventory.isStockInUse(tx, stocked),
          await inventory.isStockInUse(tx, stocked.toUpperCase()),
        ]);

      expect(inUse).toEqual([false, true, true]);
      expect(
        await problemOf(database.db.transaction().execute((tx) => inventory.isStockInUse(tx, randomUUID()))),
      ).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    });

    it('lockStockRows returns the known rows once and holds them until the caller commits', async () => {
      const first = await insertIngredient(database.db, { onHand: 3 });
      const second = await insertIngredient(database.db, { onHand: 7, reserved: 2 });
      let adjusted = false;
      let adjustment: Promise<unknown> = Promise.resolve();

      await database.db.transaction().execute(async (tx) => {
        const rows = await inventory.lockStockRows(tx, [second, first, first.toUpperCase(), randomUUID()]);
        expect(rows).toEqual(
          new Map([
            [first, { ingredientId: first, onHand: '3', reserved: '0', available: '3' }],
            [second, { ingredientId: second, onHand: '7', reserved: '2', available: '5' }],
          ]),
        );

        adjustment = inventory.adjustStock({ ingredientId: first, quantityDelta: 1, reason: 'OTHER' }, manager).then(() => {
          adjusted = true;
        });
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(adjusted).toBe(false);
      });

      await adjustment;
      expect(adjusted).toBe(true);
      expect((await stockOf(first)).on_hand).toBe('4');
      expect(await database.db.transaction().execute((tx) => inventory.lockStockRows(tx, []))).toEqual(new Map());
    });
  });

  describe('reads', () => {
    it('getInventoryItem returns the stock level with lowStock, and 404 for an unknown ingredient', async () => {
      const low = await insertIngredient(database.db, { name: 'Zread Low', unit: 'piece', lowStockThreshold: 5, onHand: 5 });
      const inactiveLow = await insertIngredient(database.db, { active: false, lowStockThreshold: 5, onHand: 1 });

      expect(await inventory.getInventoryItem(low)).toEqual({
        ingredientId: low,
        ingredientName: 'Zread Low',
        ingredientActive: true,
        unit: 'piece',
        onHand: 5,
        reserved: 0,
        available: 5,
        lowStockThreshold: 5,
        lowStock: true,
        updatedAt: expect.stringMatching(ISO_TIME),
      });
      expect((await inventory.getInventoryItem(inactiveLow)).lowStock).toBe(false);
      expect(await problemOf(inventory.getInventoryItem(randomUUID()))).toMatchObject({ status: 404 });
    });

    it('listInventory searches without case, filters by active and low stock, and pages by name', async () => {
      const beta = await insertIngredient(database.db, { name: 'Zlist Beta', lowStockThreshold: 1, onHand: 10 });
      const alpha = await insertIngredient(database.db, { name: 'zlist alpha', lowStockThreshold: 20, onHand: 10 });
      const gamma = await insertIngredient(database.db, { name: 'Zlist Gamma', active: false, lowStockThreshold: 20 });
      await insertIngredient(database.db, { name: 'Zlist_100%', onHand: 1 });

      const page1 = await inventory.listInventory({ page: 1, size: 2, search: 'ZLIST ' });
      const page2 = await inventory.listInventory({ page: 2, size: 2, search: 'ZLIST ' });
      expect(page1.items.map((item) => item.ingredientId)).toEqual([alpha, beta]);
      expect(page2.items.map((item) => item.ingredientId)).toEqual([gamma]);
      expect(page1.page).toEqual({ number: 1, size: 2, totalItems: 3, totalPages: 2 });

      const active = await inventory.listInventory({ page: 1, size: 20, search: 'zlist ', active: true });
      expect(active.items.map((item) => item.ingredientId)).toEqual([alpha, beta]);
      const low = await inventory.listInventory({ page: 1, size: 20, search: 'zlist', lowStock: true });
      expect(low.items.map((item) => item.ingredientId)).toEqual([alpha]);

      // Names are unique without case, so one row per page walks the same order as one big page.
      const single = await Promise.all(
        [1, 2, 3].map((page) => inventory.listInventory({ page, size: 1, search: 'zlist ' })),
      );
      expect(single.flatMap((page) => page.items.map((item) => item.ingredientId))).toEqual([alpha, beta, gamma]);

      // % and _ are matched as plain characters.
      const literal = await inventory.listInventory({ page: 1, size: 20, search: '_100%' });
      expect(literal.items.map((item) => item.ingredientName)).toEqual(['Zlist_100%']);
    });
  });
});
