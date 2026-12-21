import type { NestExpressApplication } from '@nestjs/platform-express';
import { sql } from 'kysely';
import { OrdersService } from '../../src/orders/orders.service';
import { startApi } from '../support/api-app';
import { insertIngredient, insertUser } from '../support/fixtures';
import { insertOrderableMenuItem, orderTableCounts, stockOf } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

describeWithDatabase('order creation rollback after stock reservation on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let app: NestExpressApplication | undefined;

  beforeAll(async () => {
    database = await createTestDatabase('orders_create_rollback');
    app = await startApi(database.db);
  });

  afterAll(async () => {
    if (app) await app.close();
    else await database?.destroy();
  });

  it('O12 rolls back creation when idempotency completion fails and safely retries the same request', async () => {
    if (!app) throw new Error('Test API failed to start');
    const { db } = database;
    const manager = await insertUser(db, 'MANAGER');
    const waiter = await insertUser(db, 'WAITER');
    const ingredientId = await insertIngredient(db, { onHand: 10 });
    const menuItemId = await insertOrderableMenuItem(db, {
      updatedBy: manager,
      lines: [{ ingredientId, quantity: '3' }],
    });
    const key = 'o12-create-rollback';
    const command = { userId: waiter, idempotencyKey: key, order: { items: [{ menuItemId, quantity: 2 }] } };
    const service = app.get(OrdersService);
    const readState = async () => ({
      counts: await orderTableCounts(db),
      stock: await stockOf(db, ingredientId),
      audit: await db.selectFrom('audit_logs').selectAll().orderBy('id').execute(),
    });
    const before = await readState();
    expect(Object.values(before.counts).every((count) => count === 0)).toBe(true);
    expect(before.stock).toEqual({ on_hand: '10', reserved: '0', available: '10' });

    // The trigger proves the order, reservation and stock movement already exist in this transaction
    // before raising the injected error at the final idempotency write.
    await sql`
      CREATE FUNCTION o12_fail_completion() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM reservations r
          JOIN stock_movements m ON m.reservation_id = r.id
          WHERE r.ingredient_id = ${sql.lit(ingredientId)}::uuid
            AND r.status = 'ACTIVE' AND r.quantity = 6 AND m.type = 'RESERVE'
        ) OR NOT EXISTS (
          SELECT 1 FROM inventory WHERE ingredient_id = ${sql.lit(ingredientId)}::uuid AND reserved = 6
        ) THEN
          RAISE EXCEPTION 'O12 expected reservation writes were not present';
        END IF;
        RAISE EXCEPTION 'O12 injected failure at idempotency completion';
      END;
      $$
    `.execute(db);
    try {
      await sql`
        CREATE TRIGGER o12_fail_completion BEFORE UPDATE ON idempotency_records
        FOR EACH ROW WHEN (NEW.idempotency_key = ${sql.lit(key)})
        EXECUTE FUNCTION o12_fail_completion()
      `.execute(db);

      await expect(service.createOrder(command)).rejects.toMatchObject({
        code: 'P0001', message: 'O12 injected failure at idempotency completion',
      });
      expect(await readState()).toEqual(before);
    } finally {
      await sql`DROP TRIGGER IF EXISTS o12_fail_completion ON idempotency_records`.execute(db);
      await sql`DROP FUNCTION o12_fail_completion()`.execute(db);
    }

    const created = await service.createOrder(command);
    expect(created).toMatchObject({ status: 201, replayed: false, body: { status: 'PENDING' } });
    expect(await orderTableCounts(db)).toEqual({
      orders: 1, order_items: 1, order_status_history: 1, reservations: 1, stock_movements: 1,
      idempotency_records: 1,
    });
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '10', reserved: '6', available: '4' });

    const committed = await readState();
    expect(await service.createOrder(command)).toMatchObject({ status: 201, replayed: true, body: created.body });
    expect(await readState()).toEqual(committed);
  });
});
