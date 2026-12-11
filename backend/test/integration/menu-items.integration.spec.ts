import { randomUUID } from 'node:crypto';
import { sql, type Transaction } from 'kysely';
import { AuditService } from '../../src/audit/audit.service';
import { CatalogService } from '../../src/catalog/catalog.service';
import { MenuItemsService } from '../../src/catalog/menu-items/menu-items.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import { DatabaseService } from '../../src/database/database.service';
import type { Database, OrderStatus } from '../../src/database/database.types';
import { OrdersRepository } from '../../src/orders/orders.repository';
import { insertIngredient, insertOrderItem, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

// MenuItemsService and CatalogService on a real PostgreSQL server, with the real RecipesService.
// Lock tests hold transactions open with gates and show blocking through pg_blocking_pids(); every
// wait is bounded so a deadlock fails the test instead of hanging the run.

const WAIT_MS = 10_000;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

function within<T>(promise: Promise<T>, label: string, ms = WAIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: not settled within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function track<T>(promise: Promise<T>) {
  const state = { settled: false };
  const tracked = promise.finally(() => {
    state.settled = true;
  });
  tracked.catch(() => undefined);
  return { promise: tracked, state };
}

async function problemOf(call: Promise<unknown>): Promise<ProblemDetails> {
  try {
    await call;
  } catch (error) {
    if (error instanceof ProblemException) return error.toProblem();
    throw error;
  }
  throw new Error('expected a ProblemException');
}

describeWithDatabase('MenuItemsService and CatalogService on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let menuItems: MenuItemsService;
  let catalog: CatalogService;
  let manager: string;

  beforeAll(async () => {
    database = await createTestDatabase('menu_items');
    const databaseService = new DatabaseService(database.db);
    // The real open-order check of OrderLookup (OrderQueriesService delegates to the repository).
    const orders = new OrdersRepository();
    menuItems = new MenuItemsService(databaseService, new RecipesService(databaseService, new AuditService()), {
      hasOpenOrdersForMenuItem: (executor, menuItemId) => orders.hasOpenOrderWithMenuItem(executor, menuItemId),
    });
    catalog = new CatalogService();
    manager = await insertUser(database.db, 'MANAGER');
  });

  afterAll(async () => {
    await database?.destroy();
  });

  const unique = (label: string) => `${label} ${randomUUID().slice(0, 8)}`;

  function menuItemsNamed(name: string) {
    return database.db.selectFrom('menu_items').selectAll().where('name', '=', name).execute();
  }

  async function waitUntilBlockedBy(holderPid: number): Promise<string> {
    const deadline = Date.now() + WAIT_MS;
    for (;;) {
      const result = await sql<{ query: string }>`
        select query from pg_stat_activity where ${holderPid} = any(pg_blocking_pids(pid))
      `.execute(database.db);
      if (result.rows.length > 0) return result.rows[0].query;
      if (Date.now() > deadline) throw new Error(`no session was blocked by ${holderPid} within ${WAIT_MS} ms`);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  describe('createMenuItem', () => {
    it('creates the menu item with recipe version 1 and answers availablePortions read in the same transaction', async () => {
      const flour = await insertIngredient(database.db, { name: unique('Flour'), onHand: 10 });
      const name = unique('Margherita');

      const created = await menuItems.createMenuItem(
        { name: `  ${name} `, description: 'Classic', price: 180.5, recipe: { lines: [{ ingredientId: flour, quantity: 3 }] } },
        manager,
      );

      // Without the transaction, getAvailablePortions couldn't see the uncommitted recipe (404).
      expect(created).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name,
        description: 'Classic',
        price: 180.5,
        active: true,
        availablePortions: 3,
        createdAt: expect.stringMatching(ISO_TIME),
        updatedAt: expect.stringMatching(ISO_TIME),
      });
      const recipes = await database.db
        .selectFrom('recipes')
        .select(['version', 'is_current', 'updated_by'])
        .where('menu_item_id', '=', created.id)
        .execute();
      expect(recipes).toEqual([{ version: 1, is_current: true, updated_by: manager }]);
    });

    it('creates nothing when the recipe uses an inactive ingredient', async () => {
      const inactive = await insertIngredient(database.db, { name: unique('Retired'), active: false });
      const name = unique('Rolled back');

      const problem = await problemOf(
        menuItems.createMenuItem({ name, price: 10, recipe: { lines: [{ ingredientId: inactive, quantity: 1 }] } }, manager),
      );

      expect(problem).toMatchObject({ status: 422, code: 'INGREDIENT_INACTIVE' });
      expect(await menuItemsNamed(name)).toEqual([]);
    });

    it('stores the largest numeric(12,2) price, and answers 422 on price above it without creating anything', async () => {
      const ingredient = await insertIngredient(database.db, { name: unique('Saffron'), onHand: 1 });
      const recipe = { lines: [{ ingredientId: ingredient, quantity: 1 }] };
      const largest = unique('Largest price');
      const tooLarge = unique('Too large');
      const recipesBefore = await database.db.selectFrom('recipes').select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();

      await expect(menuItems.createMenuItem({ name: largest, price: 9999999999.99, recipe }, manager)).resolves.toMatchObject({
        price: 9999999999.99,
      });
      expect((await menuItemsNamed(largest))[0].price).toBe('9999999999.99');

      const problem = await problemOf(menuItems.createMenuItem({ name: tooLarge, price: 10000000000, recipe }, manager));
      expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', errors: [{ field: 'price' }] });
      expect(await menuItemsNamed(tooLarge)).toEqual([]);
      const recipesAfter = await database.db.selectFrom('recipes').select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
      expect(Number(recipesAfter.n)).toBe(Number(recipesBefore.n) + 1);
    });

    it('rejects extra decimals from a caller without the DTO, instead of letting numeric(12,2) round them', async () => {
      const ingredient = await insertIngredient(database.db, { name: unique('Pepper'), onHand: 1 });
      const name = unique('Rounded');

      const problem = await problemOf(
        menuItems.createMenuItem({ name, price: 1.005, recipe: { lines: [{ ingredientId: ingredient, quantity: 1 }] } }, manager),
      );

      expect(problem).toMatchObject({ status: 422, errors: [{ field: 'price' }] });
      expect(await menuItemsNamed(name)).toEqual([]);
    });

    it('answers 0 portions for an archived menu item and allows names that already exist', async () => {
      const ingredient = await insertIngredient(database.db, { name: unique('Basil'), onHand: 100 });
      const name = unique('Same name');
      const recipe = { lines: [{ ingredientId: ingredient, quantity: 1 }] };

      const archived = await menuItems.createMenuItem({ name, price: 0, active: false, recipe }, manager);
      const second = await menuItems.createMenuItem({ name, price: 5, recipe }, manager);

      expect(archived).toMatchObject({ active: false, availablePortions: 0, price: 0 });
      expect(archived).not.toHaveProperty('description');
      expect(second).toMatchObject({ active: true, availablePortions: 100 });
      expect(await menuItemsNamed(name)).toHaveLength(2);
    });
  });

  describe('getMenuItem and listMenuItems', () => {
    it('returns a menu item by id in any letter case, and 404 for an unknown id', async () => {
      const ingredient = await insertIngredient(database.db, { name: unique('Tomato'), onHand: 9 });
      const created = await menuItems.createMenuItem(
        { name: unique('Get'), price: 12.34, recipe: { lines: [{ ingredientId: ingredient, quantity: 2 }] } },
        manager,
      );

      await expect(menuItems.getMenuItem(created.id.toUpperCase())).resolves.toEqual(created);
      expect(await problemOf(menuItems.getMenuItem(randomUUID()))).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    });

    it('searches without case, matches % and _ literally, filters by active, pages by name and adds portions', async () => {
      // No "i" in the prefix: case folding of "I"/"i" depends on the database ctype.
      const prefix = `Zcat${randomUUID().slice(0, 8)}`;
      const ingredient = await insertIngredient(database.db, { name: unique('Cheese'), onHand: 20 });
      const recipe = { lines: [{ ingredientId: ingredient, quantity: 4 }] };
      for (const [name, active] of [
        [`${prefix} 50% off`, true],
        [`${prefix} 50x off`, true],
        [`${prefix} a_b`, true],
        [`${prefix} aXb`, false],
        [`${prefix.toLowerCase()} Beta`, true],
      ] as const) {
        await menuItems.createMenuItem({ name, price: 1, active, recipe }, manager);
      }

      const percent = await menuItems.listMenuItems({ page: 1, size: 20, search: `${prefix} 50%` });
      expect(percent.items.map((item) => item.name)).toEqual([`${prefix} 50% off`]);
      const underscore = await menuItems.listMenuItems({ page: 1, size: 20, search: `${prefix} a_` });
      expect(underscore.items.map((item) => item.name)).toEqual([`${prefix} a_b`]);
      expect((await menuItems.listMenuItems({ page: 1, size: 20, search: prefix.toUpperCase() })).page.totalItems).toBe(5);

      const active = await menuItems.listMenuItems({ page: 1, size: 20, search: prefix, active: true });
      expect(active.page.totalItems).toBe(4);
      expect(active.items.every((item) => item.availablePortions === 5)).toBe(true);
      const archived = await menuItems.listMenuItems({ page: 1, size: 20, search: prefix, active: false });
      expect(archived.items.map((item) => [item.name, item.availablePortions])).toEqual([[`${prefix} aXb`, 0]]);

      const page1 = await menuItems.listMenuItems({ page: 1, size: 2, search: prefix });
      const page3 = await menuItems.listMenuItems({ page: 3, size: 2, search: prefix });
      expect(page1.page).toEqual({ number: 1, size: 2, totalItems: 5, totalPages: 3 });
      expect(page1.items.map((item) => item.name)).toEqual([`${prefix} 50% off`, `${prefix} 50x off`]);
      expect(page3.items.map((item) => item.name)).toEqual([`${prefix.toLowerCase()} Beta`]);
    });
  });

  describe('CatalogService.lockMenuItemsForOrder', () => {
    async function twoMenuItems() {
      const ingredient = await insertIngredient(database.db, { name: unique('Dough'), onHand: 50 });
      const recipe = { lines: [{ ingredientId: ingredient, quantity: 1 }] };
      const first = await menuItems.createMenuItem({ name: unique('Lock A'), price: 10.5, recipe }, manager);
      const second = await menuItems.createMenuItem({ name: unique('Lock B'), price: 20, active: false, recipe }, manager);
      return [first, second];
    }

    it('returns the locked menu items by id and leaves an unknown id out of the map', async () => {
      const [first, second] = await twoMenuItems();
      const unknown = randomUUID();

      const locked = await database.db.transaction().execute((tx) =>
        catalog.lockMenuItemsForOrder(tx, [second.id.toUpperCase(), first.id, second.id]),
      );
      expect(locked).toEqual(
        new Map([
          [first.id, { active: true, name: first.name, price: '10.50' }],
          [second.id, { active: false, name: second.name, price: '20.00' }],
        ]),
      );

      const withUnknown = await database.db.transaction().execute((tx) => catalog.lockMenuItemsForOrder(tx, [first.id, unknown]));
      expect(withUnknown).toEqual(new Map([[first.id, { active: true, name: first.name, price: '10.50' }]]));
      expect(withUnknown.has(unknown)).toBe(false);
    });

    it('holds the rows FOR SHARE until commit: another share lock goes through, archiving waits', async () => {
      const [first] = await twoMenuItems();
      const reached = deferred<number>();
      const release = deferred();
      const holder = track(
        database.db.transaction().execute(async (tx: Transaction<Database>) => {
          await catalog.lockMenuItemsForOrder(tx, [first.id]);
          const pid = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(tx);
          reached.resolve(pid.rows[0].pid);
          await release.promise;
        }),
      );

      let archive: ReturnType<typeof track> | undefined;
      try {
        const holderPid = await within(reached.promise, 'share lock');

        // A second order can lock the same menu item at the same time.
        await within(
          database.db.transaction().execute((tx) => catalog.lockMenuItemsForOrder(tx, [first.id])),
          'second share lock',
        );

        // Archiving updates the row, so it has to wait for the order.
        archive = track(database.db.updateTable('menu_items').set({ active: false }).where('id', '=', first.id).execute());
        const blockedQuery = await waitUntilBlockedBy(holderPid);
        expect(blockedQuery).toMatch(/^update "menu_items"/);
        expect(archive.state.settled).toBe(false);
      } finally {
        release.resolve();
      }

      await within(holder.promise, 'holder');
      if (archive === undefined) throw new Error('archive did not start');
      await within(archive.promise, 'archive');
      const row = await database.db.selectFrom('menu_items').select('active').where('id', '=', first.id).executeTakeFirstOrThrow();
      expect(row.active).toBe(false);
    });
  });

  describe('updateMenuItem and archiveMenuItem', () => {
    async function soup(extra: { description?: string } = {}) {
      const ingredient = await insertIngredient(database.db, { name: unique('Tomato'), onHand: 900 });
      return menuItems.createMenuItem(
        { name: unique('Soup'), price: 80, ...extra, recipe: { lines: [{ ingredientId: ingredient, quantity: 300 }] } },
        manager,
      );
    }

    /** An order with the menu item in the given status; returns the order item id. */
    async function orderWith(menuItemId: string, status: OrderStatus) {
      const itemId = await insertOrderItem(database.db, menuItemId, 1, manager);
      const item = await database.db.selectFrom('order_items').select('order_id').where('id', '=', itemId).executeTakeFirstOrThrow();
      // The columns the orders CHECK constraints require for each status.
      const now = new Date();
      const columns = {
        PENDING: {},
        PREPARING: { preparation_started_at: now },
        READY: { preparation_started_at: now, ready_at: now },
        CANCELLED: { cancelled_by: manager, cancelled_at: now, previous_status: 'PENDING' as const, late_cancellation: false },
      }[status];
      await database.db.updateTable('orders').set({ status, ...columns }).where('id', '=', item.order_id).execute();
      return itemId;
    }

    const stored = (id: string) =>
      database.db.selectFrom('menu_items').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

    it('replaces name, price and active, keeps the description when it is left out, and answers the portions', async () => {
      const item = await soup({ description: 'Served hot' });

      const updated = await menuItems.updateMenuItem(item.id, { name: '  Soup of the day ', price: 95.5, active: true });

      expect(updated).toMatchObject({ id: item.id, name: 'Soup of the day', description: 'Served hot', price: 95.5, active: true, availablePortions: 3 });
      expect(updated.updatedAt).toMatch(ISO_TIME);
      expect(Date.parse(updated.updatedAt)).toBeGreaterThanOrEqual(Date.parse(item.updatedAt));
      const replaced = await menuItems.updateMenuItem(item.id, { name: 'Soup', description: 'Cold', price: 95.5, active: true });
      expect(replaced.description).toBe('Cold');
      // The recipe is not touched.
      const recipes = await database.db.selectFrom('recipes').select('version').where('menu_item_id', '=', item.id).execute();
      expect(recipes.map((row) => row.version)).toEqual([1]);
    });

    it.each(['PENDING', 'PREPARING'] as const)('answers 409 RESOURCE_IN_USE for DELETE and for PUT active: false while a %s order has the item, and changes nothing', async (status) => {
      const item = await soup();
      await orderWith(item.id, status);
      const before = await stored(item.id);

      expect(await problemOf(menuItems.archiveMenuItem(item.id))).toMatchObject({ status: 409, code: 'RESOURCE_IN_USE' });
      expect(await problemOf(menuItems.updateMenuItem(item.id, { name: 'Renamed', price: 1, active: false }))).toMatchObject({
        status: 409,
        code: 'RESOURCE_IN_USE',
      });
      expect(await stored(item.id)).toEqual(before);
    });

    it.each(['READY', 'CANCELLED'] as const)('archives while only a %s order has the item; the order keeps its reference', async (status) => {
      const item = await soup();
      const orderItem = await orderWith(item.id, status);

      await menuItems.archiveMenuItem(item.id);

      expect((await stored(item.id)).active).toBe(false);
      const reference = await database.db.selectFrom('order_items').select(['menu_item_id', 'menu_item_name_snapshot']).where('id', '=', orderItem).executeTakeFirstOrThrow();
      expect(reference).toEqual({ menu_item_id: item.id, menu_item_name_snapshot: 'Snapshot' });
      expect((await menuItems.getMenuItem(item.id)).availablePortions).toBe(0);
      // Archiving again changes nothing; PUT active: true restores it.
      const archivedAt = (await stored(item.id)).updated_at;
      await menuItems.archiveMenuItem(item.id);
      expect((await stored(item.id)).updated_at).toEqual(archivedAt);
      expect((await menuItems.updateMenuItem(item.id, { name: item.name, price: item.price, active: true })).availablePortions).toBe(3);
    });

    it('answers 404 for an unknown menu item', async () => {
      const unknown = randomUUID();
      expect(await problemOf(menuItems.archiveMenuItem(unknown))).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      expect(await problemOf(menuItems.updateMenuItem(unknown, { name: 'A', price: 1, active: true }))).toMatchObject({ status: 404 });
    });

    it('waits for an order that is being created with the item, then answers 409 and leaves the item active', async () => {
      const item = await soup();
      const reached = deferred<number>();
      const release = deferred();
      // The order side of the protocol: lock the menu item FOR SHARE and insert a PENDING order with it.
      const order = track(
        database.db.transaction().execute(async (tx: Transaction<Database>) => {
          await catalog.lockMenuItemsForOrder(tx, [item.id]);
          await insertOrderItem(tx, item.id, 1, manager);
          const pid = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(tx);
          reached.resolve(pid.rows[0].pid);
          await release.promise;
        }),
      );

      let archive: ReturnType<typeof track> | undefined;
      try {
        const orderPid = await within(reached.promise, 'order lock');
        archive = track(menuItems.archiveMenuItem(item.id));
        expect(await waitUntilBlockedBy(orderPid)).toMatch(/for update$/);
        expect(archive.state.settled).toBe(false);
      } finally {
        release.resolve();
      }

      await within(order.promise, 'order');
      if (archive === undefined) throw new Error('archive did not start');
      expect(await problemOf(within(archive.promise, 'archive'))).toMatchObject({ status: 409, code: 'RESOURCE_IN_USE' });
      expect((await stored(item.id)).active).toBe(true);
    });

    it('lets an order that comes after the archive see the item as inactive', async () => {
      const item = await soup();
      await menuItems.archiveMenuItem(item.id);

      const locked = await database.db.transaction().execute((tx) => catalog.lockMenuItemsForOrder(tx, [item.id]));
      expect(locked.get(item.id)?.active).toBe(false);
    });
  });
});
