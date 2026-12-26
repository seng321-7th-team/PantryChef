import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { KYSELY } from '../../src/database/database.constants';
import type { ActiveOrderStatus, Database, OrderStatus, Role } from '../../src/database/database.types';
import { OrderQueriesService } from '../../src/orders/order-queries.service';
import type { Order, OrderPage } from '../../src/orders/order.types';
import { signTestToken } from '../support/auth-fixtures';
import { createMigratedSchema, describeWithDatabase, kyselyForSchema, type MigratedSchema } from '../support/integration-schema';

/**
 * GET /v1/orders and GET /v1/orders/{orderId} on a real PostgreSQL server, through the real
 * HTTP pipeline (S3-16 plan §10, items 11 and 12). The test data is inserted directly with
 * Kysely into a schema of the test's own; the API uses a second pool on the same schema.
 */

interface SeedUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
}

interface SeedItem {
  /** Set it to make the ID order differ from the request order (`line_no`). */
  id?: string;
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: string;
  note?: string;
}

interface SeedChange {
  from: ActiveOrderStatus | null;
  to: OrderStatus;
  by: SeedUser;
  at: string;
  reason?: string;
}

interface SeedOrder {
  status: OrderStatus;
  createdBy: SeedUser;
  createdAt: string;
  updatedAt?: string;
  tableLabel?: string;
  note?: string;
  preparationStartedAt?: string;
  readyAt?: string;
  cancellation?: { by: SeedUser; at: string; previousStatus: ActiveOrderStatus; late: boolean; reason?: string };
  items: SeedItem[];
  history: SeedChange[];
}

interface SeededOrder {
  id: string;
  orderNumber: number;
  itemIds: string[];
}

describeWithDatabase('GET /v1/orders on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let schema: MigratedSchema;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  /** SQL text of every statement the API sends, including BEGIN and COMMIT. */
  const executed: string[] = [];

  const users: Record<'waiter' | 'formerWaiter' | 'chef' | 'manager', SeedUser> = {
    waiter: { id: '', username: 'it.waiter', fullName: 'Integration Waiter', role: 'WAITER' },
    formerWaiter: { id: '', username: 'it.former', fullName: 'Former Waiter', role: 'WAITER' },
    chef: { id: '', username: 'it.chef', fullName: 'Integration Chef', role: 'CHEF' },
    manager: { id: '', username: 'it.manager', fullName: 'Integration Manager', role: 'MANAGER' },
  };
  const menu: Record<'pizza' | 'salad' | 'soup' | 'cake' | 'pasta', string> = {
    pizza: '',
    salad: '',
    soup: '',
    cake: '',
    pasta: '',
  };
  /** O1 … O5, see beforeAll. */
  const orders: SeededOrder[] = [];

  function summary(user: SeedUser) {
    return { id: user.id, username: user.username, fullName: user.fullName };
  }

  async function seedOrder(order: SeedOrder): Promise<SeededOrder> {
    const total = order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
    const { id, order_number } = await db
      .insertInto('orders')
      .values({
        status: order.status,
        table_label: order.tableLabel ?? null,
        note: order.note ?? null,
        total_price: total.toFixed(2),
        created_by: order.createdBy.id,
        created_at: order.createdAt,
        updated_at: order.updatedAt ?? order.createdAt,
        preparation_started_at: order.preparationStartedAt ?? null,
        ready_at: order.readyAt ?? null,
        cancelled_by: order.cancellation?.by.id ?? null,
        cancelled_at: order.cancellation?.at ?? null,
        cancel_reason: order.cancellation?.reason ?? null,
        previous_status: order.cancellation?.previousStatus ?? null,
        late_cancellation: order.cancellation?.late ?? null,
      })
      .returning(['id', 'order_number'])
      .executeTakeFirstOrThrow();
    const itemIds: string[] = [];
    for (const item of order.items) {
      const row = await db
        .insertInto('order_items')
        .values({
          ...(item.id !== undefined && { id: item.id }),
          order_id: id,
          menu_item_id: item.menuItemId,
          recipe_version: 1,
          menu_item_name_snapshot: item.name,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          note: item.note ?? null,
          line_no: itemIds.length + 1,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      itemIds.push(row.id);
    }
    for (const change of order.history) {
      await db
        .insertInto('order_status_history')
        .values({
          order_id: id,
          from_status: change.from,
          to_status: change.to,
          changed_by: change.by.id,
          changed_at: change.at,
          reason: change.reason ?? null,
        })
        .execute();
    }
    return { id, orderNumber: Number(order_number), itemIds };
  }

  beforeAll(async () => {
    schema = await createMigratedSchema('orders_read');
    db = schema.db;

    for (const user of Object.values(users)) {
      ({ id: user.id } = await db
        .insertInto('users')
        .values({
          username: user.username,
          full_name: user.fullName,
          password_hash: 'not-a-real-hash',
          role: user.role,
          active: user !== users.formerWaiter,
        })
        .returning('id')
        .executeTakeFirstOrThrow());
    }
    const menuNames = { pizza: 'Margherita Pizza', salad: 'Garden Salad', soup: 'Lentil Soup', cake: 'Cheesecake', pasta: 'Archived Pasta' };
    for (const key of Object.keys(menu) as (keyof typeof menu)[]) {
      ({ id: menu[key] } = await db
        .insertInto('menu_items')
        .values({ name: menuNames[key], price: '10.00' })
        .returning('id')
        .executeTakeFirstOrThrow());
      await db
        .insertInto('recipes')
        .values({ menu_item_id: menu[key], version: 1, is_current: true, updated_by: users.manager.id })
        .execute();
    }

    const { waiter, formerWaiter, chef, manager } = users;
    // O1: PENDING, the oldest order.
    orders.push(
      await seedOrder({
        status: 'PENDING',
        createdBy: waiter,
        createdAt: '2026-12-01T09:00:00Z',
        tableLabel: 'T1',
        note: 'No onions',
        items: [
          // The first item has the greater ID, so ID order and request order differ.
          {
            id: 'f0000000-0000-4000-8000-000000000001',
            menuItemId: menu.pizza,
            name: 'Margherita Pizza',
            quantity: 2,
            unitPrice: '120.50',
            note: 'Extra crispy',
          },
          { id: '00000000-0000-4000-8000-000000000002', menuItemId: menu.salad, name: 'Garden Salad', quantity: 1, unitPrice: '75.25' },
        ],
        history: [{ from: null, to: 'PENDING', by: waiter, at: '2026-12-01T09:00:00Z' }],
      }),
    );
    // O2: PREPARING, created at the same moment as O3.
    orders.push(
      await seedOrder({
        status: 'PREPARING',
        createdBy: waiter,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:05:00Z',
        tableLabel: 'T2',
        preparationStartedAt: '2026-12-01T10:05:00Z',
        items: [{ menuItemId: menu.soup, name: 'Lentil Soup', quantity: 3, unitPrice: '60.00' }],
        history: [
          { from: null, to: 'PENDING', by: waiter, at: '2026-12-01T10:00:00Z' },
          { from: 'PENDING', to: 'PREPARING', by: chef, at: '2026-12-01T10:05:00Z' },
        ],
      }),
    );
    // O3: READY, by a waiter whose account is now inactive.
    orders.push(
      await seedOrder({
        status: 'READY',
        createdBy: formerWaiter,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:20:00Z',
        preparationStartedAt: '2026-12-01T10:10:00Z',
        readyAt: '2026-12-01T10:20:00Z',
        items: [{ menuItemId: menu.cake, name: 'Cheesecake', quantity: 1, unitPrice: '90.00' }],
        history: [
          { from: null, to: 'PENDING', by: formerWaiter, at: '2026-12-01T10:00:00Z' },
          { from: 'PENDING', to: 'PREPARING', by: chef, at: '2026-12-01T10:10:00Z' },
          { from: 'PREPARING', to: 'READY', by: chef, at: '2026-12-01T10:20:00Z' },
        ],
      }),
    );
    // O4: CANCELLED while PENDING.
    orders.push(
      await seedOrder({
        status: 'CANCELLED',
        createdBy: waiter,
        createdAt: '2026-12-01T11:00:00Z',
        updatedAt: '2026-12-01T11:05:00Z',
        cancellation: { by: manager, at: '2026-12-01T11:05:00Z', previousStatus: 'PENDING', late: false, reason: 'Guest left' },
        items: [{ menuItemId: menu.cake, name: 'Cheesecake', quantity: 2, unitPrice: '90.00' }],
        history: [
          { from: null, to: 'PENDING', by: waiter, at: '2026-12-01T11:00:00Z' },
          { from: 'PENDING', to: 'CANCELLED', by: manager, at: '2026-12-01T11:05:00Z', reason: 'Guest left' },
        ],
      }),
    );
    // O5: PENDING, created exactly at the `to` bound used below.
    orders.push(
      await seedOrder({
        status: 'PENDING',
        createdBy: formerWaiter,
        createdAt: '2026-12-01T12:00:00Z',
        items: [{ menuItemId: menu.pizza, name: 'Margherita Pizza', quantity: 1, unitPrice: '120.50' }],
        history: [{ from: null, to: 'PENDING', by: formerWaiter, at: '2026-12-01T12:00:00Z' }],
      }),
    );

    // The API gets a pool of its own on the same schema; app.close() destroys it.
    const apiDb = kyselyForSchema(schema.name, {
      log: (event) => {
        executed.push(event.query.sql);
      },
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(KYSELY).useValue(apiDb).compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
    await schema?.drop();
  });

  const [O1, O2, O3, O4, O5] = [0, 1, 2, 3, 4];

  async function get<T>(path: string, role: Role = 'WAITER', expectedStatus = 200): Promise<T> {
    const user = Object.values(users).find((candidate) => candidate.role === role) ?? users.waiter;
    const token = await signTestToken({ sub: user.id, role, permissions: [] });
    const response = await request(server).get(path).set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(expectedStatus);
    return response.body as T;
  }

  /** Order numbers of a page, to compare with the seeded orders. */
  function numbersOf(page: OrderPage): number[] {
    return page.items.map((order) => order.orderNumber);
  }

  function numbers(...indexes: number[]): number[] {
    return indexes.map((index) => orders[index].orderNumber);
  }

  describe('GET /v1/orders', () => {
    it('returns every order, newest first, ties broken by order number', async () => {
      const page = await get<OrderPage>('/v1/orders');

      expect(numbersOf(page)).toEqual(numbers(O5, O4, O3, O2, O1));
      expect(page.page).toEqual({ number: 1, size: 20, totalItems: 5, totalPages: 1 });
    });

    it('sorts oldest first with sort=createdAt, ties broken by order number', async () => {
      const page = await get<OrderPage>('/v1/orders?sort=createdAt');

      expect(numbersOf(page)).toEqual(numbers(O1, O2, O3, O4, O5));
    });

    it('filters by the repeated status parameter', async () => {
      expect(numbersOf(await get<OrderPage>('/v1/orders?status=PENDING&status=PREPARING&sort=createdAt'))).toEqual(
        numbers(O1, O2, O5),
      );
      expect(numbersOf(await get<OrderPage>('/v1/orders?status=READY'))).toEqual(numbers(O3));
      expect(numbersOf(await get<OrderPage>('/v1/orders?status=CANCELLED&status=READY'))).toEqual(numbers(O4, O3));
    });

    it('filters by createdBy, also together with status', async () => {
      expect(numbersOf(await get<OrderPage>(`/v1/orders?createdBy=${users.formerWaiter.id}`))).toEqual(numbers(O5, O3));
      expect(
        numbersOf(await get<OrderPage>(`/v1/orders?createdBy=${users.waiter.id}&status=PENDING&status=PREPARING`)),
      ).toEqual(numbers(O2, O1));
      expect(numbersOf(await get<OrderPage>('/v1/orders?createdBy=00000000-0000-4000-8000-000000000000'))).toEqual([]);
    });

    it('includes orders created exactly at `from` and excludes those created exactly at `to`', async () => {
      const page = await get<OrderPage>('/v1/orders?from=2026-12-01T10:00:00Z&to=2026-12-01T12:00:00Z&sort=createdAt');

      expect(numbersOf(page)).toEqual(numbers(O2, O3, O4));
      expect(page.page.totalItems).toBe(3);
    });

    it('reads from and to with a UTC offset', async () => {
      const page = await get<OrderPage>(
        '/v1/orders?from=2026-12-01T13:00:00%2B03:00&to=2026-12-01T14:00:00%2B03:00&sort=createdAt',
      );

      expect(numbersOf(page)).toEqual(numbers(O2, O3));
    });

    it('accepts from and to with a fraction PostgreSQL cannot read; from stays inclusive, to exclusive', async () => {
      const zeros = '0'.repeat(150);

      const page = await get<OrderPage>(
        `/v1/orders?from=2026-12-01T10:00:00.${zeros}Z&to=2026-12-01T12:00:00.${zeros}Z&sort=createdAt`,
      );

      expect(numbersOf(page)).toEqual(numbers(O2, O3, O4));
      expect(page.page.totalItems).toBe(3);
    });

    it('reads a 150-digit fraction as its first nine digits', async () => {
      const long = await get<OrderPage>(`/v1/orders?from=2026-12-01T09:00:00.${'1'.repeat(150)}Z&sort=createdAt`);
      const nine = await get<OrderPage>('/v1/orders?from=2026-12-01T09:00:00.111111111Z&sort=createdAt');

      expect(long).toEqual(nine);
      // O1, created at 09:00:00 exactly, is before from.
      expect(numbersOf(long)).toEqual(numbers(O2, O3, O4, O5));
    });

    it('returns an empty page when from is later than to (K11)', async () => {
      const page = await get<OrderPage>('/v1/orders?from=2026-12-01T12:00:00Z&to=2026-12-01T09:00:00Z');

      expect(page).toEqual({ items: [], page: { number: 1, size: 20, totalItems: 0, totalPages: 0 } });
    });

    it('pages with page and size and reports the page metadata', async () => {
      const first = await get<OrderPage>('/v1/orders?size=2');
      const second = await get<OrderPage>('/v1/orders?size=2&page=2');
      const third = await get<OrderPage>('/v1/orders?size=2&page=3');
      const beyond = await get<OrderPage>('/v1/orders?size=2&page=4');

      expect(numbersOf(first)).toEqual(numbers(O5, O4));
      expect(numbersOf(second)).toEqual(numbers(O3, O2));
      expect(numbersOf(third)).toEqual(numbers(O1));
      expect(beyond.items).toEqual([]);
      expect([first.page, second.page, third.page, beyond.page]).toEqual(
        [1, 2, 3, 4].map((number) => ({ number, size: 2, totalItems: 5, totalPages: 3 })),
      );
    });

    it('reads a page with the same statements whatever its size: the account check, then one snapshot with five queries', async () => {
      for (const size of [1, 5]) {
        executed.length = 0;
        await get<OrderPage>(`/v1/orders?size=${size}`);

        expect(executed).toHaveLength(8);
        // The per-request account check of JwtAuthGuard (ADR-013, S4-16) runs before the handler.
        expect(executed[0]).toMatch(/^select "users"\."id", "users"\."role", "users"\."active", "user_permissions"\."permission" from "users"/);
        expect(executed[1]).toBe('start transaction isolation level repeatable read read only');
        expect(executed[2]).toMatch(/^select count\(\*\) as "total" from "orders"/);
        expect(executed[3]).toMatch(/^select "orders"\.\* from "orders"/);
        expect(executed[4]).toMatch(/from "order_items"/);
        expect(executed[5]).toMatch(/from "order_status_history"/);
        expect(executed[6]).toMatch(/from "users"/);
        expect(executed[7]).toBe('commit');
      }
    });

    it.each<Role>(['MANAGER', 'CHEF', 'WAITER'])('is open to %s', async (role) => {
      await get<OrderPage>('/v1/orders?size=1', role);
    });

    it('returns 400 VALIDATION_FAILED for an invalid parameter', async () => {
      const problem = await get<{ code: string; errors: { field: string }[] }>(
        '/v1/orders?status=PENDING&status=PENDING',
        'WAITER',
        400,
      );

      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(problem.errors.map((error) => error.field)).toEqual(['status']);
    });
  });

  describe('GET /v1/orders/{orderId}', () => {
    it('returns the Order schema field by field, numeric columns as numbers, items in request order', async () => {
      const { id, orderNumber, itemIds } = orders[O1];

      const order = await get<Order>(`/v1/orders/${id}`, 'CHEF');

      const expected = {
        id,
        orderNumber,
        tableLabel: 'T1',
        note: 'No onions',
        status: 'PENDING',
        items: [
          {
            id: itemIds[0],
            menuItemId: menu.pizza,
            menuItemName: 'Margherita Pizza',
            quantity: 2,
            unitPrice: 120.5,
            recipeVersion: 1,
            note: 'Extra crispy',
          },
          {
            id: itemIds[1],
            menuItemId: menu.salad,
            menuItemName: 'Garden Salad',
            quantity: 1,
            unitPrice: 75.25,
            recipeVersion: 1,
          },
        ], // in request order (line_no), although the second item has the smaller ID
        totalPrice: 316.25,
        createdBy: summary(users.waiter),
        createdAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T09:00:00.000Z',
        statusHistory: [{ toStatus: 'PENDING', changedBy: summary(users.waiter), changedAt: '2026-12-01T09:00:00.000Z' }],
      };
      expect(order).toStrictEqual(expected);
      expect(Object.keys(order)).toEqual(Object.keys(expected));
    });

    it('returns preparation time and the status history oldest first', async () => {
      const order = await get<Order>(`/v1/orders/${orders[O2].id}`, 'MANAGER');

      expect(order).toMatchObject({
        status: 'PREPARING',
        totalPrice: 180,
        updatedAt: '2026-12-01T10:05:00.000Z',
        preparationStartedAt: '2026-12-01T10:05:00.000Z',
      });
      expect(order).not.toHaveProperty('readyAt');
      expect(order.statusHistory).toStrictEqual([
        { toStatus: 'PENDING', changedBy: summary(users.waiter), changedAt: '2026-12-01T10:00:00.000Z' },
        {
          fromStatus: 'PENDING',
          toStatus: 'PREPARING',
          changedBy: summary(users.chef),
          changedAt: '2026-12-01T10:05:00.000Z',
        },
      ]);
    });

    it('returns the ready time and the summary of an inactive creator', async () => {
      const order = await get<Order>(`/v1/orders/${orders[O3].id}`);

      expect(order).toMatchObject({
        status: 'READY',
        createdBy: summary(users.formerWaiter),
        preparationStartedAt: '2026-12-01T10:10:00.000Z',
        readyAt: '2026-12-01T10:20:00.000Z',
      });
      expect(order).not.toHaveProperty('tableLabel');
      expect(order.statusHistory.map((change) => change.toStatus)).toEqual(['PENDING', 'PREPARING', 'READY']);
    });

    it('returns the cancellation of a cancelled order', async () => {
      const order = await get<Order>(`/v1/orders/${orders[O4].id}`);

      expect(order.cancellation).toStrictEqual({
        previousStatus: 'PENDING',
        late: false,
        reason: 'Guest left',
        cancelledBy: summary(users.manager),
        cancelledAt: '2026-12-01T11:05:00.000Z',
      });
      expect(order.statusHistory[1]).toStrictEqual({
        fromStatus: 'PENDING',
        toStatus: 'CANCELLED',
        changedBy: summary(users.manager),
        changedAt: '2026-12-01T11:05:00.000Z',
        reason: 'Guest left',
      });
    });

    it('returns the same body as the order in GET /v1/orders', async () => {
      const page = await get<OrderPage>('/v1/orders');

      for (const listed of page.items) {
        expect(await get<Order>(`/v1/orders/${listed.id}`)).toEqual(listed);
      }
    });

    it('returns 404 RESOURCE_NOT_FOUND for an unknown ID', async () => {
      const unknown = '00000000-0000-4000-8000-000000000000';

      const problem = await get<Record<string, unknown>>(`/v1/orders/${unknown}`, 'WAITER', 404);

      expect(problem).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND', instance: `/v1/orders/${unknown}` });
    });

    it('returns 400 VALIDATION_FAILED for an ID that is not a UUID', async () => {
      const problem = await get<{ code: string; errors: { field: string }[] }>('/v1/orders/1', 'WAITER', 400);

      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(problem.errors.map((error) => error.field)).toEqual(['orderId']);
    });
  });

  describe('OrderQueriesService.hasOpenOrdersForMenuItem', () => {
    it('is true for a menu item in a PENDING order', async () => {
      // Only O1 (PENDING) contains the salad.
      await expect(app.get(OrderQueriesService).hasOpenOrdersForMenuItem(db, menu.salad)).resolves.toBe(true);
    });

    it('is true for a menu item in a PREPARING order', async () => {
      // Only O2 (PREPARING) contains the soup.
      await expect(app.get(OrderQueriesService).hasOpenOrdersForMenuItem(db, menu.soup)).resolves.toBe(true);
    });

    it('is false for a menu item without orders', async () => {
      await expect(app.get(OrderQueriesService).hasOpenOrdersForMenuItem(db, menu.pasta)).resolves.toBe(false);
    });

    it("runs in the caller's transaction, after the menu item row is locked as archiving does", async () => {
      const service = app.get(OrderQueriesService);

      const result = await db.transaction().execute(async (trx) => {
        await trx.selectFrom('menu_items').select('id').where('id', '=', menu.soup).forUpdate().execute();
        return service.hasOpenOrdersForMenuItem(trx, menu.soup);
      });

      expect(result).toBe(true);
    });
  });
});
