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
/** What `select clock_timestamp()::text` returns: microseconds are kept. */
const AT = '2026-12-09 20:41:07.123456+00';

function database(updatedRows = 1) {
  return resultScriptedKysely((query: CompiledQuery): QueryResult<unknown> => {
    if (query.sql.startsWith('select clock_timestamp()')) {
      return { rows: [{ ts: AT }] };
    }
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
      { orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: CHEF_ID, at: AT },
      'update "orders" set "status" = $1, "updated_at" = $2::timestamptz, "preparation_started_at" = $3::timestamptz where "orders"."id" = $4 and "orders"."status" = $5',
      ['PREPARING', AT, AT, ORDER_ID, 'PENDING'],
    ],
    [
      { orderId: ORDER_ID, from: 'PREPARING', to: 'READY', changedBy: CHEF_ID, at: AT },
      'update "orders" set "status" = $1, "updated_at" = $2::timestamptz, "ready_at" = $3::timestamptz where "orders"."id" = $4 and "orders"."status" = $5',
      ['READY', AT, AT, ORDER_ID, 'PREPARING'],
    ],
  ])('writes %j: the target column, guarded by the previous status', async (change, updateSql, parameters) => {
    const fake = database();

    await fake.db.transaction().execute((tx) => repository.changeStatus(tx, change));

    const [update, history] = fake.driver.queries;
    expect(update.sql).toBe(updateSql);
    expect(update.parameters).toEqual(parameters);
    expect(history.sql).toBe(
      'insert into "order_status_history" ("order_id", "from_status", "to_status", "changed_by", "reason", "changed_at") values ($1, $2, $3, $4, $5, $6::timestamptz)',
    );
    expect(history.parameters).toEqual([ORDER_ID, change.from, change.to, CHEF_ID, null, AT]);
  });

  it.each<[string, OrderStatusChange, boolean]>([
    ['a PENDING cancellation', { orderId: ORDER_ID, from: 'PENDING', to: 'CANCELLED', changedBy: CHEF_ID, at: AT }, false],
    ['a late cancellation', { orderId: ORDER_ID, from: 'READY', to: 'CANCELLED', changedBy: CHEF_ID, reason: 'Customer left', at: AT }, true],
  ])('fills the cancellation columns of %s (ck_orders_cancellation)', async (_case, change, late) => {
    const fake = database();

    await fake.db.transaction().execute((tx) => repository.changeStatus(tx, change));

    const [update, history] = fake.driver.queries;
    expect(update.sql).toBe(
      'update "orders" set "status" = $1, "updated_at" = $2::timestamptz, "cancelled_by" = $3, "cancelled_at" = $4::timestamptz, ' +
        '"cancel_reason" = $5, "previous_status" = $6, "late_cancellation" = $7 where "orders"."id" = $8 and "orders"."status" = $9',
    );
    expect(update.parameters).toEqual(['CANCELLED', AT, CHEF_ID, AT, change.reason ?? null, change.from, late, ORDER_ID, change.from]);
    expect(history.parameters).toEqual([ORDER_ID, change.from, 'CANCELLED', CHEF_ID, change.reason ?? null, AT]);
  });

  it('reads one clock_timestamp() value as text, so the microseconds stay', async () => {
    const fake = database();

    const at = await fake.db.transaction().execute((tx) => repository.readStatusChangeTime(tx));

    expect(at).toBe(AT);
    expect(fake.driver.queries.map((query) => query.sql)).toEqual(['select clock_timestamp()::text as ts']);
  });

  it('stores a sent reason in the history row', async () => {
    const fake = database();

    await fake.db.transaction().execute((tx) =>
      repository.changeStatus(tx, { orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: CHEF_ID, reason: 'Rush order', at: AT }),
    );

    expect(fake.driver.queries[1].parameters).toEqual([ORDER_ID, 'PENDING', 'PREPARING', CHEF_ID, 'Rush order', AT]);
  });

  it('fails, and writes no history, when the status guard does not match exactly one row', async () => {
    const fake = database(0);

    await expect(
      fake.db.transaction().execute((tx) => repository.changeStatus(tx, { orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: CHEF_ID, at: AT })),
    ).rejects.toThrow('Expected to change the status of 1 order from PENDING, changed 0.');
    expect(fake.driver.queries).toHaveLength(1);
  });
});
