import { randomUUID } from 'node:crypto';
import { sql, type Transaction } from 'kysely';
import { AuditService } from '../../src/audit/audit.service';
import { CatalogService } from '../../src/catalog/catalog.service';
import { MenuItemsService } from '../../src/catalog/menu-items/menu-items.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import { DatabaseService } from '../../src/database/database.service';
import type { Database } from '../../src/database/database.types';
import { insertIngredient, insertUser } from '../support/fixtures';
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
    menuItems = new MenuItemsService(databaseService, new RecipesService(databaseService, new AuditService()));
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
});
