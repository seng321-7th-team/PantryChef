import type { CompiledQuery, QueryResult } from 'kysely';
import { resultScriptedKysely } from '../../test/support/result-scripted-kysely';
import type { OrderStatusChange } from './order.types';
import { OrdersRepository } from './orders.repository';

/**
 * The status change statements of OrdersRepository (S3-17, S3-18), checked as SQL. Their effect on
 * PostgreSQL is tested in test/integration/orders-status*.integration.spec.ts.
 */

const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
const CHEF_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a03';

function database(updatedRows = 1) {
  return resultScriptedKysely((query: CompiledQuery): QueryResult<unknown> => {
    if (query.sql.startsWith('select')) {
      return { rows: [{ id: ORDER_ID, order_number: '1042', status: 'PENDING' }] };
    }
    if (query.sql.startsWith('update "orders"')) {
      return { rows: [], numAffectedRows: BigInt(updatedRows) };
    }
    if (query.sql.startsWith('insert into "order_status_history"')) {
      return { rows: [], numAffectedRows: 1n };
    }
    throw new Error(`Unexpected query: ${query.sql}`);
  });
}

describe('OrdersRepository status changes', () => {
  const repository = new OrdersRepository();

  it('locks the order row FOR UPDATE and reads what the transition rules need', async () => {
    const fake = database();

    const locked = await fake.db.transaction().execute((tx) => repository.lockOrderForStatusChange(tx, ORDER_ID));

    expect(locked).toEqual({ id: ORDER_ID, order_number: '1042', status: 'PENDING' });
    expect(fake.driver.queries[0].sql).toBe(
      'select "orders"."id", "orders"."order_number", "orders"."status" from "orders" where "orders"."id" = $1 for update',
    );
    expect(fake.driver.queries[0].parameters).toEqual([ORDER_ID]);
  });

  it.each<[OrderStatusChange, string, unknown[]]>([
    [
      { orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: CHEF_ID },
      'update "orders" set "status" = $1, "updated_at" = now(), "preparation_started_at" = now() where "orders"."id" = $2 and "orders"."status" = $3',
      ['PREPARING', ORDER_ID, 'PENDING'],
    ],
    [
      { orderId: ORDER_ID, from: 'PREPARING', to: 'READY', changedBy: CHEF_ID },
      'update "orders" set "status" = $1, "updated_at" = now(), "ready_at" = now() where "orders"."id" = $2 and "orders"."status" = $3',
      ['READY', ORDER_ID, 'PREPARING'],
    ],
  ])('writes %j: the target column, guarded by the previous status', async (change, updateSql, parameters) => {
    const fake = database();

    await fake.db.transaction().execute((tx) => repository.changeStatus(tx, change));

    const [update, history] = fake.driver.queries;
    expect(update.sql).toBe(updateSql);
    expect(update.parameters).toEqual(parameters);
    expect(history.sql).toBe(
      'insert into "order_status_history" ("order_id", "from_status", "to_status", "changed_by", "reason") values ($1, $2, $3, $4, $5)',
    );
    expect(history.parameters).toEqual([ORDER_ID, change.from, change.to, CHEF_ID, null]);
  });

  it.each<[string, OrderStatusChange, boolean]>([
    ['a PENDING cancellation', { orderId: ORDER_ID, from: 'PENDING', to: 'CANCELLED', changedBy: CHEF_ID }, false],
    ['a late cancellation', { orderId: ORDER_ID, from: 'READY', to: 'CANCELLED', changedBy: CHEF_ID, reason: 'Customer left' }, true],
  ])('fills the cancellation columns of %s (ck_orders_cancellation)', async (_case, change, late) => {
    const fake = database();

    await fake.db.transaction().execute((tx) => repository.changeStatus(tx, change));

    const [update, history] = fake.driver.queries;
    expect(update.sql).toBe(
      'update "orders" set "status" = $1, "updated_at" = now(), "cancelled_by" = $2, "cancelled_at" = now(), ' +
        '"cancel_reason" = $3, "previous_status" = $4, "late_cancellation" = $5 where "orders"."id" = $6 and "orders"."status" = $7',
    );
    expect(update.parameters).toEqual(['CANCELLED', CHEF_ID, change.reason ?? null, change.from, late, ORDER_ID, change.from]);
    expect(history.parameters).toEqual([ORDER_ID, change.from, 'CANCELLED', CHEF_ID, change.reason ?? null]);
  });

  it('stores a sent reason in the history row', async () => {
    const fake = database();

    await fake.db.transaction().execute((tx) =>
      repository.changeStatus(tx, { orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: CHEF_ID, reason: 'Rush order' }),
    );

    expect(fake.driver.queries[1].parameters).toEqual([ORDER_ID, 'PENDING', 'PREPARING', CHEF_ID, 'Rush order']);
  });

  it('fails, and writes no history, when the status guard does not match exactly one row', async () => {
    const fake = database(0);

    await expect(
      fake.db.transaction().execute((tx) => repository.changeStatus(tx, { orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: CHEF_ID })),
    ).rejects.toThrow('Expected to change the status of 1 order from PENDING, changed 0.');
    expect(fake.driver.queries).toHaveLength(1);
  });
});
