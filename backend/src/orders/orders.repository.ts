import { Injectable } from '@nestjs/common';
import { sql, type Expression, type ExpressionBuilder, type Kysely, type SqlBool } from 'kysely';
import type { Database, OrderStatus } from '../database/database.types';
import type {
  IngredientDemand,
  IngredientShortfall,
  InsertedOrder,
  LockedOrder,
  NewOrder,
  OrderItemRow,
  OrderListQuery,
  OrderRow,
  OrderStatusChange,
  StatusHistoryRow,
} from './order.types';

/** Orders that still hold reservations or are being prepared. */
export const OPEN_ORDER_STATUSES: readonly OrderStatus[] = ['PENDING', 'PREPARING'];

/** A validated RFC 3339 date-time, compared as `timestamptz` with its full precision. */
function timestamptz(value: string) {
  return sql<Date>`${value}::timestamptz`;
}

/** WHERE clause of `GET /orders`; served by ix_orders_status_created_at and ix_orders_created_by. */
function listFilter(eb: ExpressionBuilder<Database, 'orders'>, query: OrderListQuery): Expression<SqlBool> {
  const conditions: Expression<SqlBool>[] = [];
  if (query.status !== undefined) {
    conditions.push(eb('orders.status', 'in', query.status));
  }
  if (query.createdBy !== undefined) {
    conditions.push(eb('orders.created_by', '=', query.createdBy));
  }
  if (query.from !== undefined) {
    conditions.push(eb('orders.created_at', '>=', timestamptz(query.from)));
  }
  if (query.to !== undefined) {
    conditions.push(eb('orders.created_at', '<', timestamptz(query.to)));
  }
  return eb.and(conditions);
}

/**
 * Queries on the tables of the Orders module: `orders`, `order_items` and
 * `order_status_history` (ADR-002). Every method takes the executor to run on, normally the
 * caller's transaction, and returns snake_case rows; order.mapper.ts builds the API shape.
 */
@Injectable()
export class OrdersRepository {
  /** Number of orders that match the `GET /orders` filters. */
  async countOrders(executor: Kysely<Database>, query: OrderListQuery): Promise<number> {
    const { total } = await executor
      .selectFrom('orders')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where((eb) => listFilter(eb, query))
      .executeTakeFirstOrThrow();
    return Number(total);
  }

  /**
   * One page of matching orders, by `created_at` in the requested direction. Orders created
   * at the same moment are kept in a stable order by `order_number`, in the same direction.
   */
  findOrderPage(executor: Kysely<Database>, query: OrderListQuery, offset: number): Promise<OrderRow[]> {
    const direction = query.sort === 'createdAt' ? 'asc' : 'desc';
    return executor
      .selectFrom('orders')
      .selectAll('orders')
      .where((eb) => listFilter(eb, query))
      .orderBy('orders.created_at', direction)
      .orderBy('orders.order_number', direction)
      .limit(query.size)
      .offset(offset)
      .execute();
  }

  findOrderById(executor: Kysely<Database>, orderId: string): Promise<OrderRow | undefined> {
    return executor.selectFrom('orders').selectAll('orders').where('orders.id', '=', orderId).executeTakeFirst();
  }

  /**
   * Items of the given orders, each order's items in the order of the `POST /orders` request
   * (`line_no`, unique per order: uq_order_items_order_id_line_no).
   */
  async findItems(executor: Kysely<Database>, orderIds: readonly string[]): Promise<OrderItemRow[]> {
    if (orderIds.length === 0) {
      return [];
    }
    return executor
      .selectFrom('order_items')
      .selectAll('order_items')
      .where('order_items.order_id', 'in', orderIds)
      .orderBy('order_items.order_id')
      .orderBy('order_items.line_no')
      .execute();
  }

  /** Status history of the given orders, oldest change first (ix_order_status_history_order_time). */
  async findStatusHistory(executor: Kysely<Database>, orderIds: readonly string[]): Promise<StatusHistoryRow[]> {
    if (orderIds.length === 0) {
      return [];
    }
    return executor
      .selectFrom('order_status_history')
      .selectAll('order_status_history')
      .where('order_status_history.order_id', 'in', orderIds)
      .orderBy('order_status_history.order_id')
      .orderBy('order_status_history.changed_at')
      .orderBy('order_status_history.id')
      .execute();
  }

  /**
   * Writes a new `PENDING` order (S3-16 plan §3 step 7): the `orders` row, its items with
   * `line_no` 1…n in request order, and the creation entry of the status history
   * (`NULL → PENDING`). `total_price` is Σ unit price × quantity, computed in PostgreSQL `numeric`.
   * `created_at`, `updated_at` and `changed_at` all take the transaction's `now()`.
   */
  async insertOrder(executor: Kysely<Database>, order: NewOrder): Promise<InsertedOrder> {
    const prices = order.items.map((item) => item.unitPrice);
    const quantities = order.items.map((item) => item.quantity);
    const { id: orderId } = await executor
      .insertInto('orders')
      .values({
        status: 'PENDING',
        table_label: order.tableLabel ?? null,
        note: order.note ?? null,
        total_price: sql<string>`(SELECT sum(line.price * line.quantity)
          FROM unnest(cast(${prices} as numeric[]), cast(${quantities} as integer[])) AS line(price, quantity))`,
        created_by: order.createdBy,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    const items = await executor
      .insertInto('order_items')
      .values(
        order.items.map((item, index) => ({
          order_id: orderId,
          menu_item_id: item.menuItemId,
          recipe_version: item.recipeVersion,
          menu_item_name_snapshot: item.menuItemName,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          note: item.note ?? null,
          line_no: index + 1,
        })),
      )
      .returning(['id', 'line_no'])
      .execute();

    await executor
      .insertInto('order_status_history')
      .values({ order_id: orderId, from_status: null, to_status: 'PENDING', changed_by: order.createdBy })
      .execute();

    const itemIds = [...items].sort((a, b) => a.line_no - b.line_no).map((item) => item.id);
    return { orderId, itemIds };
  }

  /**
   * The ingredients whose total demand (Σ quantity per portion × portions over all demands) is
   * greater than `available`, by ingredient id. Sum and comparison run in PostgreSQL `numeric`, so
   * no JavaScript float is involved. Reads no table: `available` comes from the stock rows the
   * caller has locked (`lockStockRows`), and every demanded ingredient must be in it.
   */
  async findShortfalls(
    executor: Kysely<Database>,
    demands: readonly IngredientDemand[],
    available: ReadonlyMap<string, string>,
  ): Promise<IngredientShortfall[]> {
    if (demands.length === 0) {
      return [];
    }
    const { rows } = await sql<IngredientShortfall>`
      SELECT demand.ingredient_id::text AS "ingredientId",
             sum(demand.quantity * demand.portions)::text AS required,
             stock.available::text AS available
      FROM unnest(cast(${demands.map((demand) => demand.ingredientId)} as uuid[]),
                  cast(${demands.map((demand) => demand.quantityPerPortion)} as numeric[]),
                  cast(${demands.map((demand) => demand.portions)} as integer[]))
             AS demand(ingredient_id, quantity, portions)
      JOIN unnest(cast(${[...available.keys()]} as uuid[]), cast(${[...available.values()]} as numeric[]))
             AS stock(ingredient_id, available)
        ON stock.ingredient_id = demand.ingredient_id
      GROUP BY demand.ingredient_id, stock.available
      HAVING sum(demand.quantity * demand.portions) > stock.available
      ORDER BY demand.ingredient_id`.execute(executor);
    return rows;
  }

  /**
   * Locks the order row `FOR UPDATE` for a status change (S3-17/S3-18), or returns undefined for an
   * unknown ID. It is the first lock of the transaction: the stock rows come after it (lock order
   * K13, database-schema.md §7), and the order's reservations are read and changed only under it.
   */
  lockOrderForStatusChange(executor: Kysely<Database>, orderId: string): Promise<LockedOrder | undefined> {
    return executor
      .selectFrom('orders')
      .select(['orders.id', 'orders.order_number', 'orders.status'])
      .where('orders.id', '=', orderId)
      .forUpdate()
      .executeTakeFirst();
  }

  /**
   * The time of one status change: a single `clock_timestamp()` value. Read it after the order lock,
   * and give it to every write of the change. Text, so the microseconds that a JavaScript Date would
   * lose stay.
   */
  async readStatusChangeTime(executor: Kysely<Database>): Promise<string> {
    const { rows } = await sql<{ ts: string }>`select clock_timestamp()::text as ts`.execute(executor);
    return rows[0].ts;
  }

  /**
   * Writes a status change checked under the order lock: `status`, `updated_at` and the columns of the
   * target (`preparation_started_at`, `ready_at`, or for `CANCELLED` the cancellation columns that
   * `ck_orders_cancellation` requires: `late_cancellation` is true from `PREPARING` or `READY`), and
   * one `order_status_history` row. Every time of these two tables is `change.at`, the value that
   * `readStatusChangeTime` returned after the caller took the order lock: the history then follows the
   * order in which requests get the lock, not the order in which their transactions start (`now()` is
   * the transaction's start). The `WHERE status = from` guard must match exactly one row; anything else means the
   * caller did not hold the lock (a programming error).
   */
  async changeStatus(executor: Kysely<Database>, change: OrderStatusChange): Promise<void> {
    const now = sql<Date>`${change.at}::timestamptz`;
    const reason = change.reason ?? null;
    const target =
      change.to === 'PREPARING'
        ? { preparation_started_at: now }
        : change.to === 'READY'
          ? { ready_at: now }
          : {
              // ck_orders_cancellation, ck_orders_late_flag, ck_orders_late_reason
              cancelled_by: change.changedBy,
              cancelled_at: now,
              cancel_reason: reason,
              previous_status: change.from,
              late_cancellation: change.from !== 'PENDING',
            };
    const updated = await executor
      .updateTable('orders')
      .set({ status: change.to, updated_at: now, ...target })
      .where('orders.id', '=', change.orderId)
      .where('orders.status', '=', change.from)
      .executeTakeFirst();
    if (updated.numUpdatedRows !== 1n) {
      throw new Error(`Expected to change the status of 1 order from ${change.from}, changed ${updated.numUpdatedRows}.`);
    }

    await executor
      .insertInto('order_status_history')
      .values({ order_id: change.orderId, from_status: change.from, to_status: change.to, changed_by: change.changedBy, reason, changed_at: now })
      .execute();
  }

  /** True when a `PENDING` or `PREPARING` order has an item for this menu item. */
  async hasOpenOrderWithMenuItem(executor: Kysely<Database>, menuItemId: string): Promise<boolean> {
    const { has_open } = await executor
      .selectNoFrom((eb) =>
        eb
          .exists(
            eb
              .selectFrom('order_items')
              .innerJoin('orders', 'orders.id', 'order_items.order_id')
              .select((sub) => sub.lit(1).as('one'))
              .where('order_items.menu_item_id', '=', menuItemId)
              .where('orders.status', 'in', OPEN_ORDER_STATUSES),
          )
          .as('has_open'),
      )
      .executeTakeFirstOrThrow();
    return has_open === true;
  }
}
