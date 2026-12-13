import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CatalogService } from '../../src/catalog/catalog.service';
import { IngredientsService } from '../../src/catalog/ingredients/ingredients.service';
import type { Database, Role } from '../../src/database/database.types';
import { INGREDIENTS_FOR_ORDER, MENU_ITEMS_FOR_ORDER } from '../../src/orders/order-ports';
import type { Order } from '../../src/orders/order.types';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import { orderSchemaViolations, problemSchemaViolations } from '../support/contract-shapes';
import { insertIngredient, insertUser } from '../support/fixtures';
import { insertOrderableMenuItem, orderTableCounts, stockOf } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

/**
 * POST /v1/orders end to end on a real PostgreSQL server: real HTTP requests through the
 * application's own pipeline (AppModule with the global JwtAuthGuard and RolesGuard, real signed
 * JWTs, and configureApp: `/v1`, validation pipe, Problem Details filter). AppModule imports
 * OrderCreationModule, so every order port is bound as in production (order-creation.module.ts):
 * the menu item and ingredient ports to CatalogService and IngredientsService of CatalogModule.
 */

const PROBLEM_JSON = /^application\/problem\+json/;
/** Any UUID: body validation runs before the menu is looked at. */
const SOME_MENU_ITEM = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01';

describeWithDatabase('POST /v1/orders on PostgreSQL (HTTP)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  const users = { waiter: '', chef: '', manager: '' };
  let flour: string;
  let pizza: string;
  let salad: string;
  let archived: string;
  let keys = 0;

  beforeAll(async () => {
    database = await createTestDatabase('orders_create_http');
    db = database.db;
    app = await startApi(db);
    server = app.getHttpServer();
    users.waiter = await insertUser(db, 'WAITER');
    users.chef = await insertUser(db, 'CHEF');
    users.manager = await insertUser(db, 'MANAGER');

    flour = await insertIngredient(db, { name: 'Flour', unit: 'g', onHand: 100_000 });
    const tomato = await insertIngredient(db, { name: 'Tomato', unit: 'piece', onHand: 1000 });
    pizza = await insertOrderableMenuItem(db, {
      name: 'Margherita Pizza',
      price: '240.00',
      updatedBy: users.manager,
      lines: [
        { ingredientId: flour, quantity: '200' },
        { ingredientId: tomato, quantity: '2' },
      ],
    });
    salad = await insertOrderableMenuItem(db, {
      name: 'Garden Salad',
      price: '150.50',
      updatedBy: users.manager,
      lines: [{ ingredientId: tomato, quantity: '1' }],
    });
    archived = await insertOrderableMenuItem(db, {
      name: 'Archived Pasta',
      active: false,
      updatedBy: users.manager,
      lines: [{ ingredientId: flour, quantity: '100' }],
    });
  });

  // Closing the application also closes the pool (DatabaseModule).
  afterAll(() => app?.close());

  function nextKey(): string {
    keys += 1;
    return `http-order-key-${String(keys).padStart(4, '0')}`;
  }

  async function bearer(role: Role): Promise<string> {
    const id = role === 'WAITER' ? users.waiter : role === 'CHEF' ? users.chef : users.manager;
    return `Bearer ${await signTestToken({ sub: id, role, permissions: [] })}`;
  }

  /** POST /v1/orders as `role` (no token when null), with `key` as Idempotency-Key unless it is undefined. */
  async function post(body: object, key: string | undefined, role: Role | null = 'WAITER'): Promise<request.Response> {
    let pending = request(server).post('/v1/orders');
    if (role !== null) {
      pending = pending.set('Authorization', await bearer(role));
    }
    if (key !== undefined) {
      pending = pending.set('Idempotency-Key', key);
    }
    return pending.send(body);
  }

  function expectProblem(response: request.Response, status: number, code: string): void {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(response.body).toMatchObject({ status, code, instance: '/v1/orders' });
    expect(problemSchemaViolations(response.body)).toEqual([]);
    expect(response.headers.location).toBeUndefined();
  }

  const twoItems = () => ({
    tableLabel: 'T12',
    items: [
      { menuItemId: pizza, quantity: 2, note: 'Extra crispy' },
      { menuItemId: salad, quantity: 1 },
    ],
  });

  describe('production bindings', () => {
    it('AppModule binds the menu item and ingredient ports to CatalogService and IngredientsService, and POST /v1/orders answers 201', async () => {
      const menuItems: unknown = app.get(MENU_ITEMS_FOR_ORDER);
      const ingredients: unknown = app.get(INGREDIENTS_FOR_ORDER);
      expect(menuItems).toBeInstanceOf(CatalogService);
      expect(menuItems).toBe(app.get(CatalogService));
      expect(ingredients).toBeInstanceOf(IngredientsService);
      expect(ingredients).toBe(app.get(IngredientsService));

      const response = await post(twoItems(), nextKey());

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ status: 'PENDING', items: [{ menuItemId: pizza }, { menuItemId: salad }] });
    });
  });

  describe('201 Created', () => {
    it('creates the order: Location, an Order body in request order, and the same body from GET', async () => {
      const response = await post(twoItems(), nextKey());

      expect(response.status).toBe(201);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.headers['idempotent-replayed']).toBeUndefined();
      const order = response.body as Order;
      expect(orderSchemaViolations(order)).toEqual([]);
      expect(response.headers.location).toBe(`/v1/orders/${order.id}`);
      expect(order).toMatchObject({
        tableLabel: 'T12',
        status: 'PENDING',
        totalPrice: 630.5,
        createdBy: { id: users.waiter },
        items: [
          { menuItemId: pizza, menuItemName: 'Margherita Pizza', quantity: 2, unitPrice: 240, recipeVersion: 1, note: 'Extra crispy' },
          { menuItemId: salad, menuItemName: 'Garden Salad', quantity: 1, unitPrice: 150.5, recipeVersion: 1 },
        ],
        statusHistory: [{ toStatus: 'PENDING', changedBy: { id: users.waiter } }],
      });

      const read = await request(server).get(`/v1/orders/${order.id}`).set('Authorization', await bearer('CHEF'));
      expect(read.status).toBe(200);
      expect(read.body).toEqual(order);
    });

    it('answers the same key and body with the saved response and Idempotent-Replayed: true, without a second order', async () => {
      const key = nextKey();
      const first = await post(twoItems(), key);
      const before = await orderTableCounts(db);

      const second = await post(twoItems(), key);

      expect(first.status).toBe(201);
      expect(first.headers['idempotent-replayed']).toBeUndefined();
      expect(second.status).toBe(201);
      expect(second.headers['idempotent-replayed']).toBe('true');
      expect(second.headers.location).toBe(first.headers.location);
      expect((second.body as Order).id).toBe((first.body as Order).id);
      expect(second.body).toEqual(first.body);
      expect(await orderTableCounts(db)).toEqual(before);
    });
  });

  describe('before the key is checked', () => {
    it('401 UNAUTHENTICATED without a token', async () => {
      expectProblem(await post(twoItems(), nextKey(), null), 401, 'UNAUTHENTICATED');
    });

    it.each<Role>(['CHEF', 'MANAGER'])('403 FORBIDDEN for %s', async (role) => {
      expectProblem(await post(twoItems(), nextKey(), role), 403, 'FORBIDDEN');
    });

    it('400 BAD_REQUEST without Idempotency-Key', async () => {
      const response = await post(twoItems(), undefined);

      expectProblem(response, 400, 'BAD_REQUEST');
      expect(response.body).toMatchObject({ detail: 'The Idempotency-Key header is required.' });
    });

    it.each([7, 65])('400 VALIDATION_FAILED for an Idempotency-Key of %i characters', async (length) => {
      const response = await post(twoItems(), 'k'.repeat(length));

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({ errors: [{ field: 'Idempotency-Key' }] });
    });

    it.each([
      ['empty items', { items: [] }, ['items']],
      ['quantity 0', { items: [{ menuItemId: SOME_MENU_ITEM, quantity: 0 }] }, ['items[0].quantity']],
      ['a NUL character in the note', { note: 'no\u0000onions', items: [{ menuItemId: SOME_MENU_ITEM, quantity: 1 }] }, ['note']],
      ['an unknown field', { items: [{ menuItemId: SOME_MENU_ITEM, quantity: 1, price: 1 }] }, ['items[0].price']],
    ])('422 VALIDATION_FAILED with errors[] for %s', async (_case, body, fields) => {
      const response = await post(body, nextKey());

      expectProblem(response, 422, 'VALIDATION_FAILED');
      expect([...new Set((response.body as { errors: Array<{ field: string }> }).errors.map((error) => error.field))]).toEqual(fields);
    });
  });

  describe('after the key is claimed: rolled back, nothing kept', () => {
    it.each([
      ['an unknown menu item', () => '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c99'],
      ['an archived menu item', () => archived],
    ])('422 MENU_ITEM_UNAVAILABLE for %s; no order and no key are stored', async (_case, menuItemId) => {
      const before = await orderTableCounts(db);

      const response = await post({ items: [{ menuItemId: pizza, quantity: 1 }, { menuItemId: menuItemId(), quantity: 1 }] }, nextKey());

      expectProblem(response, 422, 'MENU_ITEM_UNAVAILABLE');
      expect(response.body).toMatchObject({ detail: `These menu items are archived or do not exist: ${menuItemId()}.` });
      expect(await orderTableCounts(db)).toEqual(before);
    });

    it('422 IDEMPOTENCY_KEY_REUSED for the same key with another body', async () => {
      const key = nextKey();
      expect((await post(twoItems(), key)).status).toBe(201);
      const before = await orderTableCounts(db);

      const response = await post({ ...twoItems(), tableLabel: 'T13' }, key);

      expectProblem(response, 422, 'IDEMPOTENCY_KEY_REUSED');
      expect(await orderTableCounts(db)).toEqual(before);
    });

    it('409 INSUFFICIENT_STOCK with shortages[]; no order, reservation or key is stored and the stock is unchanged', async () => {
      const saffron = await insertIngredient(db, { name: 'Saffron', unit: 'g', onHand: '1.2' });
      const risotto = await insertOrderableMenuItem(db, {
        name: 'Saffron Risotto',
        updatedBy: users.manager,
        lines: [
          { ingredientId: saffron, quantity: '0.5' },
          { ingredientId: flour, quantity: '1' },
        ],
      });
      const stock = await stockOf(db, saffron);
      const before = await orderTableCounts(db);

      const response = await post({ items: [{ menuItemId: risotto, quantity: 3 }] }, nextKey());

      expectProblem(response, 409, 'INSUFFICIENT_STOCK');
      expect(response.body).toMatchObject({
        type: '/problems/insufficient-stock',
        title: 'Insufficient stock',
        detail: 'The order needs more of 1 ingredient than is currently available.',
        shortages: [{ ingredientId: saffron, ingredientName: 'Saffron', unit: 'g', required: 1.5, available: 1.2 }],
      });
      expect(await orderTableCounts(db)).toEqual(before);
      expect(await stockOf(db, saffron)).toEqual(stock);
    });
  });
});
