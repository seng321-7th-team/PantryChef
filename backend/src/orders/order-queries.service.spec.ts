import type { CompiledQuery } from 'kysely';
import { recordingKysely } from '../../test/support/recording-kysely';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import { UsersService } from '../users/users.service';
import { ORDER_READ_TRANSACTION, OrderQueriesService } from './order-queries.service';
import type { OrderItemRow, OrderListQuery, OrderRow, StatusHistoryRow } from './order.types';
import { OrdersRepository } from './orders.repository';

const WAITER = { id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01', username: 'waiter01', full_name: 'Demo Waiter' };
const CHEF = { id: '9b2d7c10-4e5f-4a6b-8c7d-0e1f2a3b4c5d', username: 'chef01', full_name: 'Demo Chef' };
const MENU_ITEM_ID = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01';

function orderRow(n: number, overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: `7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a1${n}`,
    order_number: String(1040 + n),
    status: 'PENDING',
    table_label: null,
    note: null,
    total_price: '240.00',
    created_by: WAITER.id,
    created_at: new Date(`2026-11-05T18:3${n}:00Z`),
    updated_at: new Date(`2026-11-05T18:3${n}:00Z`),
    preparation_started_at: null,
    ready_at: null,
    cancelled_by: null,
    cancelled_at: null,
    cancel_reason: null,
    previous_status: null,
    late_cancellation: null,
    ...overrides,
  };
}

function itemRow(order: OrderRow): OrderItemRow {
  return {
    id: order.id.replace('7d1f', '0e1f'),
    order_id: order.id,
    menu_item_id: MENU_ITEM_ID,
    recipe_version: 1,
    menu_item_name_snapshot: 'Margherita Pizza',
    quantity: 1,
    unit_price: '240.00',
    note: null,
    line_no: 1,
  };
}

function historyRow(order: OrderRow, overrides: Partial<StatusHistoryRow> = {}): StatusHistoryRow {
  return {
    id: order.id.replace('7d1f', '1a2b'),
    order_id: order.id,
    from_status: null,
    to_status: 'PENDING',
    changed_by: order.created_by,
    changed_at: order.created_at,
    reason: null,
    ...overrides,
  };
}

interface Tables {
  total?: number;
  orders?: OrderRow[];
  items?: OrderItemRow[];
  history?: StatusHistoryRow[];
  users?: (typeof WAITER)[];
  hasOpen?: boolean;
}

/** Answers each repository query from `tables`, like PostgreSQL would for these rows. */
function rowsFrom(tables: Tables) {
  return (query: CompiledQuery): readonly unknown[] => {
    const { sql } = query;
    if (sql.startsWith('select count(*)')) {
      return [{ total: String(tables.total ?? tables.orders?.length ?? 0) }];
    }
    if (sql.startsWith('select exists')) {
      return [{ has_open: tables.hasOpen ?? false }];
    }
    if (sql.includes('from "orders"')) {
      return tables.orders ?? [];
    }
    if (sql.includes('from "order_items"')) {
      return tables.items ?? [];
    }
    if (sql.includes('from "order_status_history"')) {
      return tables.history ?? [];
    }
    if (sql.includes('from "users"')) {
      return tables.users ?? [];
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
}

function serviceWith(tables: Tables) {
  const { db, driver } = recordingKysely(rowsFrom(tables));
  const database = new DatabaseService(db);
  const service = new OrderQueriesService(database, new OrdersRepository(), new UsersService(database));
  return { service, driver, db };
}

const DEFAULT_QUERY: OrderListQuery = { page: 1, size: 20, sort: '-createdAt' };

describe('OrderQueriesService', () => {
  describe('listOrders', () => {
    it('reads a whole page with five queries in one REPEATABLE READ READ ONLY transaction', async () => {
      const orders = [orderRow(1), orderRow(2, { created_by: CHEF.id }), orderRow(3)];
      const { service, driver } = serviceWith({
        orders,
        items: orders.map(itemRow),
        history: orders.map((order) => historyRow(order)),
        users: [WAITER, CHEF],
      });

      const page = await service.listOrders(DEFAULT_QUERY);

      expect(driver.queries.map((query) => query.sql.split(' from ')[1].split(' ')[0])).toEqual([
        '"orders"',
        '"orders"',
        '"order_items"',
        '"order_status_history"',
        '"users"',
      ]);
      expect(driver.transactions).toEqual([
        { settings: { isolationLevel: 'repeatable read', accessMode: 'read only' }, outcome: 'commit' },
      ]);
      expect(ORDER_READ_TRANSACTION).toEqual({ isolationLevel: 'repeatable read', readOnly: true });
      expect(page.page).toEqual({ number: 1, size: 20, totalItems: 3, totalPages: 1 });
      expect(page.items.map((order) => order.orderNumber)).toEqual([1041, 1042, 1043]);
      expect(page.items[1].createdBy).toEqual({ id: CHEF.id, username: 'chef01', fullName: 'Demo Chef' });
      expect(page.items.every((order) => order.items.length === 1 && order.statusHistory.length === 1)).toBe(true);
    });

    it('loads items, history and users for every order of the page at once (no N+1)', async () => {
      const orders = [orderRow(1), orderRow(2), orderRow(3), orderRow(4)];
      const { service, driver } = serviceWith({ orders, items: [], history: [], users: [WAITER] });

      await service.listOrders(DEFAULT_QUERY);

      const ids = orders.map((order) => order.id);
      expect(driver.queries).toHaveLength(5);
      expect(driver.queries[2].parameters).toEqual(ids);
      expect(driver.queries[3].parameters).toEqual(ids);
      expect(driver.queries[4].parameters).toEqual([WAITER.id]);
    });

    it('asks for the users of the history and of a cancellation too', async () => {
      const cancelled = orderRow(1, {
        status: 'CANCELLED',
        cancelled_by: CHEF.id,
        cancelled_at: new Date('2026-11-05T18:40:00Z'),
        previous_status: 'PENDING',
        late_cancellation: false,
      });
      const { service, driver } = serviceWith({
        orders: [cancelled],
        items: [itemRow(cancelled)],
        history: [historyRow(cancelled), historyRow(cancelled, { id: 'h2', from_status: 'PENDING', to_status: 'CANCELLED', changed_by: CHEF.id })],
        users: [WAITER, CHEF],
      });

      const { items } = await service.listOrders(DEFAULT_QUERY);

      expect(driver.queries[4].parameters).toEqual([WAITER.id, CHEF.id]);
      expect(items[0].cancellation?.cancelledBy.username).toBe('chef01');
      expect(items[0].statusHistory.map((change) => change.changedBy.username)).toEqual(['waiter01', 'chef01']);
    });

    it('sends page, size, sort and every filter as bind parameters', async () => {
      const { service, driver } = serviceWith({ total: 5, orders: [] });

      await service.listOrders({
        page: 2,
        size: 2,
        status: ['PENDING', 'PREPARING'],
        sort: 'createdAt',
        createdBy: WAITER.id,
        from: '2026-12-01T09:00:00Z',
        to: '2026-12-02T09:00:00.5Z',
      });

      const [count, page] = driver.queries;
      const where =
        'where ("orders"."status" in ($1, $2) and "orders"."created_by" = $3' +
        ' and "orders"."created_at" >= $4::timestamptz and "orders"."created_at" < $5::timestamptz)';
      expect(count.sql).toBe(`select count(*) as "total" from "orders" ${where}`);
      expect(page.sql).toBe(
        `select "orders".* from "orders" ${where}` +
          ' order by "orders"."created_at" asc, "orders"."order_number" asc limit $6 offset $7',
      );
      expect(page.parameters).toEqual([
        'PENDING',
        'PREPARING',
        WAITER.id,
        '2026-12-01T09:00:00Z',
        '2026-12-02T09:00:00.5Z',
        2,
        2,
      ]);
    });

    it('sorts newest first by default, ties by order number in the same direction', async () => {
      const { service, driver } = serviceWith({ total: 1, orders: [] });

      await service.listOrders(DEFAULT_QUERY);

      expect(driver.queries[1].sql).toBe(
        'select "orders".* from "orders" where 1 = 1' +
          ' order by "orders"."created_at" desc, "orders"."order_number" desc limit $1 offset $2',
      );
      expect(driver.queries[1].parameters).toEqual([20, 0]);
    });

    it('returns an empty page after the last one with only the count query', async () => {
      const { service, driver } = serviceWith({ total: 3 });

      const page = await service.listOrders({ ...DEFAULT_QUERY, page: 2, size: 3 });

      expect(page).toEqual({ items: [], page: { number: 2, size: 3, totalItems: 3, totalPages: 1 } });
      expect(driver.queries).toHaveLength(1);
    });

    it('returns an empty first page when nothing matches', async () => {
      const { service, driver } = serviceWith({ total: 0 });

      await expect(service.listOrders(DEFAULT_QUERY)).resolves.toEqual({
        items: [],
        page: { number: 1, size: 20, totalItems: 0, totalPages: 0 },
      });
      expect(driver.queries).toHaveLength(1);
    });

    it('never sends a huge offset to the database', async () => {
      const { service, driver } = serviceWith({ total: 1 });

      const page = await service.listOrders({ ...DEFAULT_QUERY, page: Number.MAX_SAFE_INTEGER, size: 100 });

      expect(page.items).toEqual([]);
      expect(driver.queries).toHaveLength(1);
    });
  });

  describe('getOrder', () => {
    it('reads the order, its items, history and users in one REPEATABLE READ READ ONLY transaction', async () => {
      const order = orderRow(1, { status: 'PREPARING', preparation_started_at: new Date('2026-11-05T18:35:00Z') });
      const { service, driver } = serviceWith({
        orders: [order],
        items: [itemRow(order)],
        history: [
          historyRow(order),
          historyRow(order, {
            id: 'h2',
            from_status: 'PENDING',
            to_status: 'PREPARING',
            changed_by: CHEF.id,
            changed_at: new Date('2026-11-05T18:35:00Z'),
          }),
        ],
        users: [WAITER, CHEF],
      });

      const result = await service.getOrder(order.id);

      expect(driver.queries).toHaveLength(4);
      expect(driver.queries[0].sql).toBe('select "orders".* from "orders" where "orders"."id" = $1');
      expect(driver.queries[0].parameters).toEqual([order.id]);
      // Items in request order (line_no), not by ID.
      expect(driver.queries[1].sql).toBe(
        'select "order_items".* from "order_items" where "order_items"."order_id" in ($1)' +
          ' order by "order_items"."order_id", "order_items"."line_no"',
      );
      expect(driver.transactions).toEqual([
        { settings: { isolationLevel: 'repeatable read', accessMode: 'read only' }, outcome: 'commit' },
      ]);
      expect(result).toMatchObject({
        id: order.id,
        orderNumber: 1041,
        status: 'PREPARING',
        totalPrice: 240,
        preparationStartedAt: '2026-11-05T18:35:00.000Z',
        statusHistory: [{ toStatus: 'PENDING' }, { fromStatus: 'PENDING', toStatus: 'PREPARING' }],
      });
    });

    it('returns 404 RESOURCE_NOT_FOUND for an unknown ID after a single query', async () => {
      const { service, driver } = serviceWith({ orders: [] });
      const orderId = '00000000-0000-4000-8000-000000000000';

      const error = await service.getOrder(orderId).catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(ProblemException);
      const problem = error as ProblemException;
      expect(problem.getStatus()).toBe(404);
      expect(problem.code).toBe(ErrorCode.RESOURCE_NOT_FOUND);
      expect(problem.toProblem()).toMatchObject({
        type: '/problems/resource-not-found',
        title: 'Resource not found',
        status: 404,
        detail: `Order ${orderId} does not exist.`,
      });
      expect(driver.queries).toHaveLength(1);
      expect(driver.transactions[0].outcome).toBe('rollback');
    });
  });

  describe('hasOpenOrdersForMenuItem', () => {
    it.each([true, false])('returns %p from one EXISTS query on the caller executor', async (hasOpen) => {
      const own = serviceWith({});
      const caller = recordingKysely(rowsFrom({ hasOpen }));

      await expect(own.service.hasOpenOrdersForMenuItem(caller.db, MENU_ITEM_ID)).resolves.toBe(hasOpen);

      expect(own.driver.queries).toHaveLength(0);
      expect(caller.driver.queries).toHaveLength(1);
      expect(caller.driver.queries[0].sql).toBe(
        'select exists (select 1 as "one" from "order_items"' +
          ' inner join "orders" on "orders"."id" = "order_items"."order_id"' +
          ' where "order_items"."menu_item_id" = $1 and "orders"."status" in ($2, $3)) as "has_open"',
      );
      expect(caller.driver.queries[0].parameters).toEqual([MENU_ITEM_ID, 'PENDING', 'PREPARING']);
      expect(caller.driver.transactions).toEqual([]);
    });
  });
});
