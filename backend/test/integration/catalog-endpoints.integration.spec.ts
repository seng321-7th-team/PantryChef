import type { NestExpressApplication } from '@nestjs/platform-express';
import { sql } from 'kysely';
import request from 'supertest';
import type { Role } from '../../src/database/database.types';
import { call, startApi } from '../support/api-app';
import { insertIngredient, insertOrderItem, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

// The ingredient and menu item endpoints through the whole HTTP pipeline (guards, validation,
// Problem Details) on PostgreSQL, in a schema of this suite's own.

interface IngredientBody {
  id: string;
  name: string;
  unit: string;
  lowStockThreshold: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface MenuItemBody {
  id: string;
  name: string;
  description?: string;
  price: number;
  active: boolean;
  availablePortions: number;
  createdAt: string;
  updatedAt: string;
}

const UNKNOWN_ID = '7d1f2c3b-4a5e-4f60-8b7c-9d0e1f2a3b4c';
const PROBLEM_JSON = /^application\/problem\+json/;

describeWithDatabase('ingredient and menu item endpoints on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let app: NestExpressApplication;
  const users: Record<'MANAGER' | 'CHEF' | 'WAITER', { id: string; role: Role }> = {
    MANAGER: { id: '', role: 'MANAGER' },
    CHEF: { id: '', role: 'CHEF' },
    WAITER: { id: '', role: 'WAITER' },
  };

  beforeAll(async () => {
    database = await createTestDatabase('catalog_endpoints');
    app = await startApi(database.db);
    for (const role of ['MANAGER', 'CHEF', 'WAITER'] as const) {
      users[role].id = await insertUser(database.db, role);
    }
  });

  afterAll(async () => {
    await app?.close();
    await database?.destroy();
  });

  beforeEach(async () => {
    await sql`TRUNCATE audit_logs, recipe_lines, recipes, menu_items, stock_movements, inventory, ingredients CASCADE`.execute(database.db);
  });

  const manager = () => users.MANAGER;
  const createIngredient = (body: object, user = manager()) => call(app, user, 'post', '/ingredients', body);
  const counts = async () => {
    const count = async (table: 'ingredients' | 'inventory' | 'menu_items' | 'recipes' | 'audit_logs') =>
      Number((await database.db.selectFrom(table).select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow()).n);
    return {
      ingredients: await count('ingredients'),
      inventory: await count('inventory'),
      menuItems: await count('menu_items'),
      recipes: await count('recipes'),
      auditLogs: await count('audit_logs'),
    };
  };
  const auditActions = async (entityId: string) =>
    (await database.db.selectFrom('audit_logs').select(['action', 'actor_id']).where('entity_id', '=', entityId).orderBy('occurred_at').execute()).map(
      (row) => [row.action, row.actor_id],
    );

  describe('ingredients', () => {
    it('creates the ingredient and its zero stock row, with Location, and every read role can read it', async () => {
      const response = await createIngredient({ name: '  Mozzarella di Bufala ', unit: 'g', lowStockThreshold: 1000 });

      expect(response.status).toBe(201);
      const body = response.body as IngredientBody;
      expect(body).toEqual({
        id: expect.any(String),
        name: 'Mozzarella di Bufala',
        unit: 'g',
        lowStockThreshold: 1000,
        active: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(response.headers.location).toBe(`/v1/ingredients/${body.id}`);

      const stock = await database.db.selectFrom('inventory').selectAll().where('ingredient_id', '=', body.id).execute();
      expect(stock.map((row) => [Number(row.on_hand), Number(row.reserved)])).toEqual([[0, 0]]);
      expect(await database.db.selectFrom('stock_movements').selectAll().execute()).toEqual([]);

      for (const user of Object.values(users)) {
        const read = await call(app, user, 'get', `/ingredients/${body.id}`);
        expect(read.status).toBe(200);
        expect(read.body).toEqual(body);
      }
    });

    it('lists with paging, search, the active filter and name order without case, for every read role', async () => {
      for (const name of ['tomato', 'Basil', 'Onion', 'olive oil', '50%_mix']) {
        expect((await createIngredient({ name, unit: 'g', lowStockThreshold: 0 })).status).toBe(201);
      }
      await database.db.updateTable('ingredients').set({ active: false }).where('name', '=', 'Onion').execute();
      const names = (body: unknown) => (body as { items: IngredientBody[] }).items.map((item) => item.name);

      for (const user of Object.values(users)) {
        const page = await call(app, user, 'get', '/ingredients?page=1&size=2');
        expect(page.status).toBe(200);
        expect(page.body).toMatchObject({ page: { number: 1, size: 2, totalItems: 5, totalPages: 3 } });
        expect(names(page.body)).toEqual(['50%_mix', 'Basil']);
      }
      expect(names((await call(app, users.CHEF, 'get', '/ingredients?search=O')).body)).toEqual(['olive oil', 'Onion', 'tomato']);
      expect(names((await call(app, users.CHEF, 'get', '/ingredients?search=%25_')).body)).toEqual(['50%_mix']);
      expect(names((await call(app, users.WAITER, 'get', '/ingredients?active=false')).body)).toEqual(['Onion']);
    });

    it.each(['tomato', 'TOMATO', '  Tomato  '])('rejects %j with 409 while an inactive "Tomato" exists, and creates nothing', async (name) => {
      expect((await createIngredient({ name: 'Tomato', unit: 'g', lowStockThreshold: 0 })).status).toBe(201);
      await database.db.updateTable('ingredients').set({ active: false }).execute();
      const before = await counts();

      const response = await createIngredient({ name, unit: 'piece', lowStockThreshold: 1 });

      expect(response.status).toBe(409);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(response.body).toMatchObject({ status: 409, code: 'DUPLICATE_RESOURCE' });
      expect(await counts()).toEqual(before);
    });

    it('replaces name, threshold and active with PUT, and audits each change of active', async () => {
      const { id } = (await createIngredient({ name: 'Basil', unit: 'g', lowStockThreshold: 10 })).body as IngredientBody;

      const deactivated = await call(app, manager(), 'put', `/ingredients/${id}`, {
        name: ' Sweet basil ',
        unit: 'g',
        lowStockThreshold: 25.5,
        active: false,
      });
      expect(deactivated.status).toBe(200);
      expect(deactivated.body).toMatchObject({ id, name: 'Sweet basil', unit: 'g', lowStockThreshold: 25.5, active: false });

      const reactivated = await call(app, manager(), 'put', `/ingredients/${id}`, {
        name: 'Sweet basil',
        unit: 'piece',
        lowStockThreshold: 25.5,
        active: true,
      });
      expect(reactivated.status).toBe(200);
      expect(reactivated.body).toMatchObject({ unit: 'piece', active: true });

      expect(await auditActions(id)).toEqual([
        ['INGREDIENT_DEACTIVATED', users.MANAGER.id],
        ['INGREDIENT_REACTIVATED', users.MANAGER.id],
      ]);
    });

    it('answers 409 on PUT for a unit change while there is stock, and for a name used by another ingredient', async () => {
      const stocked = await insertIngredient(database.db, { name: 'Flour', unit: 'g', onHand: 500 });
      await insertIngredient(database.db, { name: 'Salt', unit: 'g' });

      const unitChange = await call(app, manager(), 'put', `/ingredients/${stocked}`, { name: 'Flour', unit: 'piece', lowStockThreshold: 0, active: true });
      expect(unitChange.status).toBe(409);
      expect(unitChange.body).toMatchObject({ code: 'RESOURCE_IN_USE' });

      const rename = await call(app, manager(), 'put', `/ingredients/${stocked}`, { name: 'SALT', unit: 'g', lowStockThreshold: 0, active: true });
      expect(rename.status).toBe(409);
      expect(rename.body).toMatchObject({ code: 'DUPLICATE_RESOURCE' });

      const row = await database.db.selectFrom('ingredients').selectAll().where('id', '=', stocked).executeTakeFirstOrThrow();
      expect([row.name, row.unit]).toEqual(['Flour', 'g']);
    });

    it('deactivates with DELETE, keeps the row and its stock, audits once and repeats without a new entry', async () => {
      const id = await insertIngredient(database.db, { name: 'Saffron', unit: 'g', onHand: 7 });

      const first = await call(app, manager(), 'delete', `/ingredients/${id}`);
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ id, name: 'Saffron', active: false });

      const again = await call(app, manager(), 'delete', `/ingredients/${id}`);
      expect(again.status).toBe(200);
      expect(again.body).toMatchObject({ id, active: false });

      expect(await auditActions(id)).toEqual([['INGREDIENT_DEACTIVATED', users.MANAGER.id]]);
      const stock = await database.db.selectFrom('inventory').select('on_hand').where('ingredient_id', '=', id).executeTakeFirstOrThrow();
      expect(Number(stock.on_hand)).toBe(7);
    });

    it.each([
      ['get', undefined],
      ['put', { name: 'Ghost', unit: 'g', lowStockThreshold: 0, active: true }],
      ['delete', undefined],
    ] as const)('answers 404 RESOURCE_NOT_FOUND to %s on an unknown id', async (method, body) => {
      const response = await call(app, manager(), method, `/ingredients/${UNKNOWN_ID}`, body);
      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
    });

    it.each(['CHEF', 'WAITER'] as const)('does not let a %s create, change or deactivate an ingredient', async (role) => {
      const id = await insertIngredient(database.db, { name: 'Garlic', unit: 'piece' });
      const before = await counts();
      const user = users[role];

      for (const response of [
        await createIngredient({ name: 'Leek', unit: 'piece', lowStockThreshold: 2 }, user),
        await call(app, user, 'put', `/ingredients/${id}`, { name: 'Garlic', unit: 'piece', lowStockThreshold: 0, active: false }),
        await call(app, user, 'delete', `/ingredients/${id}`),
      ]) {
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
      expect(await counts()).toEqual(before);
      const row = await database.db.selectFrom('ingredients').select('active').where('id', '=', id).executeTakeFirstOrThrow();
      expect(row.active).toBe(true);
    });

    it('answers 401 without a token and writes nothing', async () => {
      const id = await insertIngredient(database.db, { name: 'Pepper', unit: 'g' });
      const before = await counts();
      expect((await request(app.getHttpServer()).get('/v1/ingredients')).status).toBe(401);
      expect((await request(app.getHttpServer()).delete(`/v1/ingredients/${id}`)).status).toBe(401);
      expect(await counts()).toEqual(before);
    });
  });

  describe('menu items', () => {
    const soup = (ingredientId: string, extra: object = {}) => ({
      name: ' Tomato Soup ',
      description: 'Served hot',
      price: 80.5,
      recipe: { lines: [{ ingredientId, quantity: 300 }] },
      ...extra,
    });

    it('creates the menu item with recipe version 1 and Location; every read role reads it with availablePortions', async () => {
      const tomato = await insertIngredient(database.db, { name: 'Tomato', unit: 'g', onHand: 1000 });

      const response = await call(app, manager(), 'post', '/menu-items', soup(tomato));

      expect(response.status).toBe(201);
      const body = response.body as MenuItemBody;
      expect(body).toEqual({
        id: expect.any(String),
        name: 'Tomato Soup',
        description: 'Served hot',
        price: 80.5,
        active: true,
        availablePortions: 3,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(response.headers.location).toBe(`/v1/menu-items/${body.id}`);

      const recipe = await database.db.selectFrom('recipes').selectAll().where('menu_item_id', '=', body.id).execute();
      expect(recipe.map((row) => [row.version, row.is_current, row.updated_by])).toEqual([[1, true, users.MANAGER.id]]);

      for (const user of Object.values(users)) {
        const read = await call(app, user, 'get', `/menu-items/${body.id}`);
        expect(read.status).toBe(200);
        expect(read.body).toEqual(body);
      }
    });

    it('lists with paging, search and the active filter for every read role', async () => {
      const tomato = await insertIngredient(database.db, { name: 'Tomato', unit: 'g', onHand: 600 });
      for (const [name, active] of [['Tomato Soup', true], ['Bruschetta', true], ['Old Salad', false]] as const) {
        expect((await call(app, manager(), 'post', '/menu-items', soup(tomato, { name, active }))).status).toBe(201);
      }
      const names = (body: unknown) => (body as { items: MenuItemBody[] }).items.map((item) => [item.name, item.availablePortions]);

      for (const user of Object.values(users)) {
        const page = await call(app, user, 'get', '/menu-items?page=1&size=2');
        expect(page.status).toBe(200);
        expect(page.body).toMatchObject({ page: { number: 1, size: 2, totalItems: 3, totalPages: 2 } });
        expect(names(page.body)).toEqual([
          ['Bruschetta', 2],
          ['Old Salad', 0],
        ]);
      }
      expect(names((await call(app, users.WAITER, 'get', '/menu-items?active=true')).body)).toEqual([
        ['Bruschetta', 2],
        ['Tomato Soup', 2],
      ]);
      expect(names((await call(app, users.CHEF, 'get', '/menu-items?search=soup')).body)).toEqual([['Tomato Soup', 2]]);
    });

    it('answers 422 INGREDIENT_INACTIVE for an inactive recipe ingredient and creates nothing', async () => {
      const inactive = await insertIngredient(database.db, { name: 'Basil', unit: 'g', active: false });
      const before = await counts();

      const response = await call(app, manager(), 'post', '/menu-items', soup(inactive));

      expect(response.status).toBe(422);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(response.body).toMatchObject({ code: 'INGREDIENT_INACTIVE' });
      expect(await counts()).toEqual(before);
    });

    it('answers 404 RESOURCE_NOT_FOUND for an unknown menu item', async () => {
      const response = await call(app, users.WAITER, 'get', `/menu-items/${UNKNOWN_ID}`);
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
    });

    it.each(['CHEF', 'WAITER'] as const)('does not let a %s create a menu item', async (role) => {
      const tomato = await insertIngredient(database.db, { name: 'Tomato', unit: 'g' });
      const before = await counts();

      const response = await call(app, users[role], 'post', '/menu-items', soup(tomato));

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      expect(await counts()).toEqual(before);
    });

    it('answers 401 without a token and creates nothing', async () => {
      const tomato = await insertIngredient(database.db, { name: 'Tomato', unit: 'g' });
      const before = await counts();
      expect((await request(app.getHttpServer()).post('/v1/menu-items').send(soup(tomato))).status).toBe(401);
      expect((await request(app.getHttpServer()).get('/v1/menu-items')).status).toBe(401);
      expect(await counts()).toEqual(before);
    });

    describe('update and archive', () => {
      beforeEach(async () => {
        await sql`TRUNCATE orders CASCADE`.execute(database.db);
      });

      async function created() {
        const tomato = await insertIngredient(database.db, { name: 'Tomato', unit: 'g', onHand: 900 });
        const response = await call(app, manager(), 'post', '/menu-items', soup(tomato));
        expect(response.status).toBe(201);
        return response.body as MenuItemBody;
      }
      const update = { name: ' Soup of the day ', price: 95.5, active: true };
      const row = (id: string) => database.db.selectFrom('menu_items').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
      async function openOrder(menuItemId: string, status: 'PENDING' | 'PREPARING') {
        const itemId = await insertOrderItem(database.db, menuItemId, 1, users.WAITER.id);
        const item = await database.db.selectFrom('order_items').select('order_id').where('id', '=', itemId).executeTakeFirstOrThrow();
        // PREPARING needs preparation_started_at (orders CHECK constraint).
        await database.db
          .updateTable('orders')
          .set({ status, ...(status === 'PREPARING' ? { preparation_started_at: new Date() } : {}) })
          .where('id', '=', item.order_id)
          .execute();
      }

      it('PUT answers 200 with the updated item, and every read role sees it', async () => {
        const item = await created();

        const response = await call(app, manager(), 'put', `/menu-items/${item.id}`, update);

        expect(response.status).toBe(200);
        expect(response.body).toEqual({ ...item, name: 'Soup of the day', price: 95.5, updatedAt: expect.any(String) });
        for (const user of Object.values(users)) {
          expect((await call(app, user, 'get', `/menu-items/${item.id}`)).body).toEqual(response.body);
        }
      });

      it('DELETE answers 204 with no body, keeps the row, and PUT active: true restores it', async () => {
        const item = await created();

        const response = await call(app, manager(), 'delete', `/menu-items/${item.id}`);

        expect(response.status).toBe(204);
        expect(response.text).toBe('');
        expect((await row(item.id)).active).toBe(false);
        expect((await call(app, users.WAITER, 'get', `/menu-items/${item.id}`)).body).toMatchObject({ active: false, availablePortions: 0 });
        expect((await call(app, manager(), 'delete', `/menu-items/${item.id}`)).status).toBe(204);
        const restored = await call(app, manager(), 'put', `/menu-items/${item.id}`, { ...update, active: true });
        expect(restored.body).toMatchObject({ active: true, availablePortions: 3 });
      });

      it.each(['PENDING', 'PREPARING'] as const)('answers 409 RESOURCE_IN_USE to DELETE and to PUT active: false while a %s order has the item', async (status) => {
        const item = await created();
        await openOrder(item.id, status);
        const before = await row(item.id);

        for (const [method, body] of [['delete', undefined], ['put', { ...update, active: false }]] as const) {
          const response = await call(app, manager(), method, `/menu-items/${item.id}`, body);
          expect(response.status).toBe(409);
          expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
          expect(response.body).toMatchObject({ status: 409, code: 'RESOURCE_IN_USE' });
        }
        expect(await row(item.id)).toEqual(before);
      });

      it('answers 404 RESOURCE_NOT_FOUND to PUT and DELETE for an unknown menu item', async () => {
        for (const [method, body] of [['put', update], ['delete', undefined]] as const) {
          const response = await call(app, manager(), method, `/menu-items/${UNKNOWN_ID}`, body);
          expect(response.status).toBe(404);
          expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
        }
      });

      it.each(['CHEF', 'WAITER'] as const)('answers 403 to a %s and changes nothing', async (role) => {
        const item = await created();
        const before = await row(item.id);
        for (const [method, body] of [['put', update], ['delete', undefined]] as const) {
          const response = await call(app, users[role], method, `/menu-items/${item.id}`, body);
          expect(response.status).toBe(403);
          expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
        }
        expect(await row(item.id)).toEqual(before);
      });

      it('answers 401 without a token and 422 for an invalid body, and changes nothing', async () => {
        const item = await created();
        const before = await row(item.id);
        expect((await request(app.getHttpServer()).put(`/v1/menu-items/${item.id}`).send(update)).status).toBe(401);
        expect((await request(app.getHttpServer()).delete(`/v1/menu-items/${item.id}`)).status).toBe(401);
        const invalid = await call(app, manager(), 'put', `/menu-items/${item.id}`, { ...update, name: '   ' });
        expect(invalid.status).toBe(422);
        expect(invalid.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field: 'name' }] });
        expect(await row(item.id)).toEqual(before);
      });
    });
  });
});
