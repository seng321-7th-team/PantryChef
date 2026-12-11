import { HttpStatus, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import type { Database } from '../database/database.types';
import { runInTransaction, type TransactionOptions } from '../database/transaction';
import { UsersService } from '../users/users.service';
import type { OrderLookup } from './order-lookup.module';
import { groupByOrderId, referencedUserIds, toOrder, toPageMeta } from './order.mapper';
import type { Order, OrderListQuery, OrderPage, OrderRow } from './order.types';
import { OrdersRepository } from './orders.repository';

/**
 * Read endpoints run on one snapshot, so the count and the page (and an order and its
 * items and history) always agree.
 */
export const ORDER_READ_TRANSACTION: TransactionOptions = {
  isolationLevel: 'repeatable read',
  readOnly: true,
};

export function orderNotFound(orderId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `Order ${orderId} does not exist.`,
  });
}

/**
 * Read side of the Orders module: `GET /orders`, `GET /orders/{orderId}` and the open-order
 * check that menu item archiving uses (exported through OrderLookupModule).
 */
@Injectable()
export class OrderQueriesService implements OrderLookup {
  constructor(
    private readonly database: DatabaseService,
    private readonly orders: OrdersRepository,
    private readonly users: UsersService,
  ) {}

  /**
   * `GET /orders`: at most five queries per page (count, page, items, history, users),
   * whatever the page size.
   */
  listOrders(query: OrderListQuery): Promise<OrderPage> {
    return runInTransaction(
      this.database.db,
      async (trx) => {
        const totalItems = await this.orders.countOrders(trx, query);
        const offset = (query.page - 1) * query.size;
        // Past the last page there is nothing to read; this also keeps a huge offset out of SQL.
        const rows = offset < totalItems ? await this.orders.findOrderPage(trx, query, offset) : [];
        return { items: await this.toOrders(trx, rows), page: toPageMeta(query.page, query.size, totalItems) };
      },
      ORDER_READ_TRANSACTION,
    );
  }

  /** `GET /orders/{orderId}`: `404 RESOURCE_NOT_FOUND` for an unknown ID. */
  getOrder(orderId: string): Promise<Order> {
    return runInTransaction(
      this.database.db,
      async (trx) => {
        const order = await this.findOrder(trx, orderId);
        if (order === undefined) {
          throw orderNotFound(orderId);
        }
        return order;
      },
      ORDER_READ_TRANSACTION,
    );
  }

  /**
   * One `Order` read in the caller's transaction, or undefined for an unknown ID. `GET
   * /orders/{orderId}` and the response of `POST /orders` (S3-16) both use it, so the two bodies
   * are built by the same queries and mapper.
   */
  async findOrder(trx: Transaction<Database>, orderId: string): Promise<Order | undefined> {
    const row = await this.orders.findOrderById(trx, orderId);
    if (row === undefined) {
      return undefined;
    }
    const [order] = await this.toOrders(trx, [row]);
    return order;
  }

  /**
   * True when a `PENDING` or `PREPARING` order contains the menu item. Runs on the caller's
   * executor: menu item archiving calls it in its own transaction after locking the
   * `menu_items` row `FOR UPDATE`.
   */
  hasOpenOrdersForMenuItem(executor: Kysely<Database>, menuItemId: string): Promise<boolean> {
    return this.orders.hasOpenOrderWithMenuItem(executor, menuItemId);
  }

  /** Items, history and user summaries for all rows in three queries (no N+1). */
  private async toOrders(trx: Transaction<Database>, rows: readonly OrderRow[]): Promise<Order[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const items = groupByOrderId(await this.orders.findItems(trx, ids));
    const history = await this.orders.findStatusHistory(trx, ids);
    const users = await this.users.findSummaries(trx, referencedUserIds(rows, history));
    const historyByOrder = groupByOrderId(history);
    return rows.map((row) => toOrder(row, items.get(row.id) ?? [], historyByOrder.get(row.id) ?? [], users));
  }
}
