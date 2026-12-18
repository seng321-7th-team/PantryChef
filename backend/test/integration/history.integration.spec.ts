import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import { AuditLogsService } from '../../src/audit/audit-logs.service';
import type { AuditEntry } from '../../src/audit/audit-entry';
import { AuditService } from '../../src/audit/audit.service';
import { DatabaseService } from '../../src/database/database.service';
import type { Database } from '../../src/database/database.types';
import { InventoryService } from '../../src/inventory/inventory.service';
import { insertIngredient, insertMenuItem, insertOrderItem, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const FIRST_PAGE = { page: 1, size: 20 };

/**
 * Fixed times for the rows of the filter tests. PostgreSQL keeps microseconds and a JS Date only
 * milliseconds, so rows written a moment apart could otherwise land on the same Date.
 */
const at = (second: number) => new Date(Date.UTC(2026, 11, 1, 10, 0, second));

/**
 * A RESERVE movement as S3-16 will write it: an order with one item, an ACTIVE reservation of
 * the ingredient and the movement row. Returns the ids the movement points to.
 */
async function insertReserveMovement(
  db: Kysely<Database>,
  ingredientId: string,
  performedBy: string,
  quantity: string,
) {
  const menuItemId = await insertMenuItem(db);
  await db
    .insertInto('recipes')
    .values({
      menu_item_id: menuItemId,
      version: 1,
      is_current: true,
      updated_by: performedBy,
    })
    .execute();
  const orderItemId = await insertOrderItem(db, menuItemId, 1, performedBy);
  const { order_id: orderId } = await db
    .selectFrom('order_items')
    .select('order_id')
    .where('id', '=', orderItemId)
    .executeTakeFirstOrThrow();
  const reservation = await db
    .insertInto('reservations')
    .values({
      order_id: orderId,
      order_item_id: orderItemId,
      ingredient_id: ingredientId,
      ingredient_name_snapshot: 'Snapshot',
      unit_snapshot: 'g',
      quantity,
      status: 'ACTIVE',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const movement = await db
    .insertInto('stock_movements')
    .values({
      ingredient_id: ingredientId,
      order_id: orderId,
      reservation_id: reservation.id,
      type: 'RESERVE',
      unit_snapshot: 'g',
      quantity,
      on_hand_after: '100',
      reserved_after: quantity,
      performed_by: performedBy,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { orderId, reservationId: reservation.id, movementId: movement.id };
}

describeWithDatabase('History reads on PostgreSQL', () => {
  jest.setTimeout(60_000);

  // Each part has its own schema, so its lists only contain the rows it wrote.

  describe('InventoryService.listStockMovements', () => {
    let database: TestDatabase;
    let inventory: InventoryService;
    let manager: string;
    let waiter: string;
    let flour: string;
    let milk: string;

    beforeAll(async () => {
      database = await createTestDatabase('movements');
      inventory = new InventoryService(new DatabaseService(database.db), new AuditService());
      manager = await insertUser(database.db, 'MANAGER');
      waiter = await insertUser(database.db, 'WAITER');
      flour = await insertIngredient(database.db, { name: 'Flour', unit: 'g', onHand: 100 });
      milk = await insertIngredient(database.db, { name: 'Milk', unit: 'ml', onHand: 100 });
    });

    afterAll(async () => {
      await database.destroy();
    });

    it('returns an empty page while there is no movement', async () => {
      expect(await inventory.listStockMovements(FIRST_PAGE)).toEqual({
        items: [],
        page: { number: 1, size: 20, totalItems: 0, totalPages: 0 },
      });
    });

    it('lists every movement newest first, filters them, and pages them', async () => {
      const purchase = await inventory.adjustStock(
        {
          ingredientId: flour,
          quantityDelta: 50,
          reason: 'PURCHASE_RECEIVED',
          note: 'Weekly delivery',
        },
        manager,
      );
      const reserve = await insertReserveMovement(database.db, flour, waiter, '30');
      const waste = await inventory.adjustStock({ ingredientId: milk, quantityDelta: -0.5, reason: 'WASTE' }, manager);
      for (const [id, second] of [
        [purchase.id, 0],
        [reserve.movementId, 1],
        [waste.id, 2],
      ] as const) {
        await database.db
          .updateTable('stock_movements')
          .set({ created_at: at(second) })
          .where('id', '=', id)
          .execute();
      }

      const all = await inventory.listStockMovements(FIRST_PAGE);
      expect(all.page).toEqual({
        number: 1,
        size: 20,
        totalItems: 3,
        totalPages: 1,
      });
      expect(all.items.map((movement) => movement.id)).toEqual([waste.id, reserve.movementId, purchase.id]);
      expect(all.items[0]).toEqual({
        ...waste,
        createdAt: at(2).toISOString(),
      });
      expect(all.items[1]).toEqual({
        id: reserve.movementId,
        ingredientId: flour,
        ingredientName: 'Flour',
        unit: 'g',
        type: 'RESERVE',
        quantity: 30,
        onHandAfter: 100,
        reservedAfter: 30,
        orderId: reserve.orderId,
        reservationId: reserve.reservationId,
        performedBy: {
          id: waiter,
          username: expect.any(String),
          fullName: expect.any(String),
        },
        createdAt: at(1).toISOString(),
      });
      expect(all.items[2]).toMatchObject({
        reason: 'PURCHASE_RECEIVED',
        note: 'Weekly delivery',
      });

      const ids = async (filter: Parameters<InventoryService['listStockMovements']>[0]) =>
        (await inventory.listStockMovements(filter)).items.map((movement) => movement.id);
      expect(await ids({ ...FIRST_PAGE, ingredientId: flour })).toEqual([reserve.movementId, purchase.id]);
      expect(await ids({ ...FIRST_PAGE, ingredientId: flour.toUpperCase() })).toEqual([
        reserve.movementId,
        purchase.id,
      ]);
      expect(await ids({ ...FIRST_PAGE, orderId: reserve.orderId })).toEqual([reserve.movementId]);
      expect(await ids({ ...FIRST_PAGE, type: 'ADJUSTMENT' })).toEqual([waste.id, purchase.id]);
      expect(await ids({ ...FIRST_PAGE, type: 'ADJUSTMENT', ingredientId: milk })).toEqual([waste.id]);
      expect(await ids({ ...FIRST_PAGE, ingredientId: randomUUID() })).toEqual([]);

      // `from` includes its own instant, `to` does not.
      expect(await ids({ ...FIRST_PAGE, from: at(1).toISOString() })).toEqual([waste.id, reserve.movementId]);
      expect(await ids({ ...FIRST_PAGE, to: at(1).toISOString() })).toEqual([purchase.id]);
      expect(await ids({ ...FIRST_PAGE, from: at(1).toISOString(), to: at(2).toISOString() })).toEqual([reserve.movementId]);

      const second = await inventory.listStockMovements({ page: 2, size: 2 });
      expect(second.items.map((movement) => movement.id)).toEqual([purchase.id]);
      expect(second.page).toEqual({
        number: 2,
        size: 2,
        totalItems: 3,
        totalPages: 2,
      });
    });

    it('names the ingredient of every movement, also after a rename or a deactivation', async () => {
      const ingredientId = await insertIngredient(database.db, { name: 'Old name', unit: 'piece', onHand: 10 });
      await inventory.adjustStock({ ingredientId, quantityDelta: 2, reason: 'PURCHASE_RECEIVED' }, manager);
      const read = async () => (await inventory.listStockMovements({ ...FIRST_PAGE, ingredientId })).items;
      expect(await read()).toEqual([expect.objectContaining({ ingredientName: 'Old name', unit: 'piece' })]);

      await database.db
        .updateTable('ingredients')
        .set({ name: 'New name', active: false })
        .where('id', '=', ingredientId)
        .execute();

      expect(await read()).toEqual([
        expect.objectContaining({ ingredientId, ingredientName: 'New name', unit: 'piece', quantity: 2 }),
      ]);
    });

    it('keeps the unit of a movement after the unit of its ingredient changes', async () => {
      const ingredientId = await insertIngredient(database.db, { name: 'Unit change', unit: 'g' });
      await inventory.adjustStock({ ingredientId, quantityDelta: 500, reason: 'INITIAL_STOCK' }, manager);
      await inventory.adjustStock({ ingredientId, quantityDelta: -500, reason: 'WASTE' }, manager);
      // Allowed by PUT /ingredients/{ingredientId} once nothing is in stock or reserved.
      await database.db.updateTable('ingredients').set({ unit: 'piece' }).where('id', '=', ingredientId).execute();

      const added = await inventory.adjustStock({ ingredientId, quantityDelta: 3, reason: 'PURCHASE_RECEIVED' }, manager);

      expect(added).toMatchObject({ quantity: 3, unit: 'piece' });
      const { items } = await inventory.listStockMovements({ ...FIRST_PAGE, ingredientId });
      expect(items.map(({ quantity, unit }) => [quantity, unit])).toEqual([
        [3, 'piece'],
        [-500, 'g'],
        [500, 'g'],
      ]);
    });

    it('orders movements of one transaction by id, so pages do not overlap', async () => {
      const ingredientId = await insertIngredient(database.db, { onHand: 10 });
      await database.db.transaction().execute(async (tx) => {
        for (const quantity of ['1', '2', '3']) {
          await tx
            .insertInto('stock_movements')
            .values({
              ingredient_id: ingredientId,
              type: 'ADJUSTMENT',
              unit_snapshot: 'g',
              quantity,
              on_hand_after: '10',
              reserved_after: '0',
              reason: 'OTHER',
              performed_by: manager,
            })
            .execute();
        }
      });

      const pages = await Promise.all(
        [1, 2, 3].map((page) => inventory.listStockMovements({ page, size: 1, ingredientId })),
      );
      const ids = pages.map((page) => page.items[0].id);
      expect(new Set(ids).size).toBe(3);
      expect(ids).toEqual([...ids].sort().reverse());
    });
  });

  describe('InventoryService.listLowStockAlerts', () => {
    let database: TestDatabase;
    let inventory: InventoryService;
    let manager: string;

    beforeAll(async () => {
      database = await createTestDatabase('low_stock');
      inventory = new InventoryService(new DatabaseService(database.db), new AuditService());
      manager = await insertUser(database.db, 'MANAGER');
    });

    afterAll(async () => {
      await database.destroy();
    });

    it('lists active ingredients at or under their threshold, lowest available first', async () => {
      expect(await inventory.listLowStockAlerts()).toEqual({
        items: [],
        generatedAt: expect.stringMatching(ISO_TIME),
      });

      const under = await insertIngredient(database.db, {
        name: 'basil',
        onHand: 5,
        lowStockThreshold: 10,
      });
      const equal = await insertIngredient(database.db, {
        name: 'Cheese',
        onHand: 10,
        lowStockThreshold: 10,
      });
      await insertIngredient(database.db, {
        name: 'Above',
        onHand: 11,
        lowStockThreshold: 10,
      });
      await insertIngredient(database.db, {
        name: 'Inactive',
        active: false,
        onHand: 0,
        lowStockThreshold: 10,
      });
      const reserved = await insertIngredient(database.db, {
        name: 'Apple',
        onHand: 20,
        reserved: 15,
        lowStockThreshold: 5,
      });
      const empty = await insertIngredient(database.db, {
        name: 'Zero',
        unit: 'piece',
        onHand: 0,
        lowStockThreshold: 0,
      });

      const alerts = await inventory.listLowStockAlerts();

      expect(alerts.items.map((item) => item.ingredientId)).toEqual([empty, reserved, under, equal]);
      expect(alerts.items[1]).toEqual({
        ingredientId: reserved,
        ingredientName: 'Apple',
        ingredientActive: true,
        unit: 'g',
        onHand: 20,
        reserved: 15,
        available: 5,
        lowStockThreshold: 5,
        lowStock: true,
        updatedAt: expect.stringMatching(ISO_TIME),
      });
      expect(alerts.items.every((item) => item.lowStock)).toBe(true);
    });

    it('drops an alert as soon as stock is added', async () => {
      const ingredientId = await insertIngredient(database.db, {
        name: 'Restocked',
        onHand: 1,
        lowStockThreshold: 2,
      });
      expect((await inventory.listLowStockAlerts()).items.map((item) => item.ingredientId)).toContain(ingredientId);

      await inventory.adjustStock({ ingredientId, quantityDelta: 5, reason: 'PURCHASE_RECEIVED' }, manager);

      expect((await inventory.listLowStockAlerts()).items.map((item) => item.ingredientId)).not.toContain(ingredientId);
    });
  });

  describe('AuditLogsService.listAuditLogs', () => {
    let database: TestDatabase;
    let auditLogs: AuditLogsService;
    let manager: string;

    beforeAll(async () => {
      database = await createTestDatabase('audit_logs');
      auditLogs = new AuditLogsService(new DatabaseService(database.db));
      manager = await insertUser(database.db, 'MANAGER');
    });

    afterAll(async () => {
      await database.destroy();
    });

    /** Records the entry in its own transaction, then sets its time to `at(second)`. */
    async function record(entry: AuditEntry, second: number) {
      const id = await database.db.transaction().execute((tx) => new AuditService().record(tx, entry));
      await database.db
        .updateTable('audit_logs')
        .set({ occurred_at: at(second) })
        .where('id', '=', id)
        .execute();
      return { id };
    }

    it('returns an empty page while there is no entry', async () => {
      expect(await auditLogs.listAuditLogs(FIRST_PAGE)).toEqual({
        items: [],
        page: { number: 1, size: 20, totalItems: 0, totalPages: 0 },
      });
    });

    it('lists entries newest first in the API shape, filters them, and pages them', async () => {
      const ingredient = randomUUID();
      const order = randomUUID();
      const adjusted = await record(
        {
          action: 'STOCK_ADJUSTED',
          entityType: 'INGREDIENT',
          entityId: ingredient,
          actorId: manager,
          reason: 'WASTE',
          details: { quantityDelta: '-2' },
        },
        0,
      );
      const deactivated = await record(
        {
          action: 'INGREDIENT_DEACTIVATED',
          entityType: 'INGREDIENT',
          entityId: ingredient,
          actorId: manager,
        },
        1,
      );
      const cancelled = await record(
        {
          action: 'ORDER_LATE_CANCELLED',
          entityType: 'ORDER',
          entityId: order,
          actorId: manager,
          previousStatus: 'PREPARING',
          reason: 'Customer left',
        },
        2,
      );

      const all = await auditLogs.listAuditLogs(FIRST_PAGE);
      expect(all.page).toEqual({
        number: 1,
        size: 20,
        totalItems: 3,
        totalPages: 1,
      });
      expect(all.items).toEqual([
        {
          id: cancelled.id,
          action: 'ORDER_LATE_CANCELLED',
          actor: {
            id: manager,
            username: expect.any(String),
            fullName: expect.any(String),
          },
          entityType: 'ORDER',
          entityId: order,
          previousStatus: 'PREPARING',
          reason: 'Customer left',
          details: {},
          occurredAt: at(2).toISOString(),
        },
        {
          id: deactivated.id,
          action: 'INGREDIENT_DEACTIVATED',
          actor: {
            id: manager,
            username: expect.any(String),
            fullName: expect.any(String),
          },
          entityType: 'INGREDIENT',
          entityId: ingredient,
          details: {},
          occurredAt: at(1).toISOString(),
        },
        expect.objectContaining({
          id: adjusted.id,
          reason: 'WASTE',
          details: { quantityDelta: '-2' },
        }),
      ]);

      const ids = async (filter: Parameters<AuditLogsService['listAuditLogs']>[0]) =>
        (await auditLogs.listAuditLogs(filter)).items.map((entry) => entry.id);
      expect(await ids({ ...FIRST_PAGE, action: 'STOCK_ADJUSTED' })).toEqual([adjusted.id]);
      expect(await ids({ ...FIRST_PAGE, entityId: ingredient })).toEqual([deactivated.id, adjusted.id]);
      expect(
        await ids({
          ...FIRST_PAGE,
          entityId: ingredient.toUpperCase(),
          action: 'INGREDIENT_DEACTIVATED',
        }),
      ).toEqual([deactivated.id]);
      expect(await ids({ ...FIRST_PAGE, entityId: randomUUID() })).toEqual([]);
      expect(await ids({ ...FIRST_PAGE, from: at(1).toISOString() })).toEqual([cancelled.id, deactivated.id]);
      expect(await ids({ ...FIRST_PAGE, to: at(1).toISOString() })).toEqual([adjusted.id]);

      const second = await auditLogs.listAuditLogs({ page: 2, size: 2 });
      expect(second.items.map((entry) => entry.id)).toEqual([adjusted.id]);
      expect(second.page).toEqual({
        number: 2,
        size: 2,
        totalItems: 3,
        totalPages: 2,
      });
    });
  });
});
