import { Injectable } from '@nestjs/common';
import { sql, type Expression, type ExpressionBuilder, type Kysely, type SqlBool } from 'kysely';
import type { Database, OrderStatus } from '../database/database.types';
import type { OrderItemRow, OrderListQuery, OrderRow, StatusHistoryRow } from './order.types';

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
   * Items of the given orders. The schema has no position column, so items are sorted by
   * their ID: stable, but not necessarily the order of the original request.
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
      .orderBy('order_items.id')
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
