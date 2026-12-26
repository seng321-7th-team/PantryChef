import { Logger, type INestApplicationContext } from '@nestjs/common';
import { AuditService } from '../../src/audit/audit.service';
import { verifyPassword } from '../../src/auth/password-hash';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { seedDemoData, seedEmptyDatabase, seedOnFirstStart } from '../../src/seed/seed';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database';

describeWithDatabase('MVP demo seed on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let inventory: InventoryService;
  let recipes: RecipesService;

  const password = 'seed-integration-test-only';

  beforeAll(async () => {
    database = await createTestDatabase('seed');
    const service = new DatabaseService(database.db);
    const audit = new AuditService();

    inventory = new InventoryService(service, audit);
    recipes = new RecipesService(service, audit);

    await seedDemoData(database.db, inventory, recipes, password);
  });

  afterAll(async () => {
    await database?.destroy();
  });

  it('creates the four demo accounts with correct roles', async () => {
    const users = await database.db
      .selectFrom('users')
      .select(['username', 'role'])
      .orderBy('username')
      .execute();

    expect(users).toEqual([
      { username: 'demo_chef', role: 'CHEF' },
      { username: 'demo_manager', role: 'MANAGER' },
      { username: 'demo_waiter', role: 'WAITER' },
      { username: 'demo_waiter_late_cancel', role: 'WAITER' },
    ]);
  });

  it('grants late cancellation only to the privileged waiter', async () => {
    const permissions = await database.db
      .selectFrom('user_permissions as p')
      .innerJoin('users as u', 'u.id', 'p.user_id')
      .select(['u.username', 'p.permission'])
      .execute();

    expect(permissions).toEqual([
      {
        username: 'demo_waiter_late_cancel',
        permission: 'ORDER_LATE_CANCEL',
      },
    ]);
  });

  it('creates Tomato inventory with zero stock', async () => {
    const stock = await database.db
      .selectFrom('inventory as s')
      .innerJoin('ingredients as i', 'i.id', 's.ingredient_id')
      .select(['s.on_hand', 's.reserved', 's.available'])
      .where('i.name', '=', 'Tomato')
      .executeTakeFirstOrThrow();

    expect(Number(stock.on_hand)).toBe(0);
    expect(Number(stock.reserved)).toBe(0);
    expect(Number(stock.available)).toBe(0);

    expect(await database.db
      .selectFrom('stock_movements')
      .selectAll()
      .execute()).toHaveLength(0);
  });

  it('creates the current Tomato Soup recipe with 300 g Tomato', async () => {
    const recipe = await database.db
      .selectFrom('recipes as r')
      .innerJoin('menu_items as m', 'm.id', 'r.menu_item_id')
      .select(['r.version', 'r.is_current'])
      .where('m.name', '=', 'Tomato Soup')
      .executeTakeFirstOrThrow();

    expect(recipe.version).toBe(1);
    expect(recipe.is_current).toBe(true);

    const line = await database.db
      .selectFrom('recipe_lines as rl')
      .innerJoin('ingredients as i', 'i.id', 'rl.ingredient_id')
      .select(['rl.quantity', 'i.name'])
      .executeTakeFirstOrThrow();

    expect(line.name).toBe('Tomato');
    expect(Number(line.quantity)).toBe(300);
  });

  it('does not duplicate records when rerun', async () => {
    await seedDemoData(database.db, inventory, recipes, password);

    expect(await database.db.selectFrom('users').selectAll().execute()).toHaveLength(4);
    expect(await database.db.selectFrom('user_permissions').selectAll().execute()).toHaveLength(1);
    expect(await database.db.selectFrom('ingredients').selectAll().execute()).toHaveLength(1);
    expect(await database.db.selectFrom('inventory').selectAll().execute()).toHaveLength(1);
    expect(await database.db.selectFrom('menu_items').selectAll().execute()).toHaveLength(1);
    expect(await database.db.selectFrom('recipes').selectAll().execute()).toHaveLength(1);
    expect(await database.db.selectFrom('recipe_lines').selectAll().execute()).toHaveLength(1);
    expect(await database.db.selectFrom('stock_movements').selectAll().execute()).toHaveLength(0);
  });

  it('preserves existing password hashes when rerun with a different password', async () => {
    const before = await database.db
      .selectFrom('users')
      .select(['username', 'password_hash'])
      .orderBy('username')
      .execute();

    expect(before).toHaveLength(4);

    await seedDemoData(
      database.db,
      inventory,
      recipes,
      'different-seed-integration-test-only',
    );

    const after = await database.db
      .selectFrom('users')
      .select(['username', 'password_hash'])
      .orderBy('username')
      .execute();

    expect(after).toEqual(before);
  });

  it('seeds an empty database on the first start and skips it afterwards', async () => {
    const firstStart = await createTestDatabase('seed_first_start');

    try {
      const service = new DatabaseService(firstStart.db);
      const audit = new AuditService();
      const start = (): Promise<boolean> =>
        seedEmptyDatabase(
          firstStart.db,
          new InventoryService(service, audit),
          new RecipesService(service, audit),
          password,
        );

      expect(await start()).toBe(true);
      expect(await firstStart.db.selectFrom('users').selectAll().execute()).toHaveLength(4);

      // A manager renames the demo ingredient. The next start must not create Tomato again.
      await firstStart.db.updateTable('ingredients').set({ name: 'Cherry Tomato' }).execute();

      expect(await start()).toBe(false);
      expect(await firstStart.db.selectFrom('ingredients').select('name').execute()).toEqual([
        { name: 'Cherry Tomato' },
      ]);
    } finally {
      await firstStart.destroy();
    }
  });

  it('seeds on the first API start with the password from the environment, and skips the next start', async () => {
    const startDatabase = await createTestDatabase('seed_api_start');
    const originalPassword = process.env.DEMO_SEED_PASSWORD;
    const log = jest.spyOn(Logger, 'log').mockImplementation(() => undefined);

    try {
      const service = new DatabaseService(startDatabase.db);
      const audit = new AuditService();
      const providers = new Map<unknown, unknown>([
        [DatabaseService, service],
        [InventoryService, new InventoryService(service, audit)],
        [RecipesService, new RecipesService(service, audit)],
      ]);
      const app = { get: (token: unknown) => providers.get(token) } as unknown as INestApplicationContext;
      const accounts = () =>
        startDatabase.db.selectFrom('users').select(['username', 'password_hash']).orderBy('username').execute();

      process.env.DEMO_SEED_PASSWORD = 'first-start-test-only';
      await seedOnFirstStart(app);

      const created = await accounts();
      expect(created).toHaveLength(4);
      expect(await verifyPassword('first-start-test-only', created[0].password_hash)).toBe(true);
      expect(log).toHaveBeenLastCalledWith(expect.stringContaining('demo data loaded'), 'Seed');

      process.env.DEMO_SEED_PASSWORD = 'another-test-only';
      await seedOnFirstStart(app);

      expect(await accounts()).toEqual(created);
      expect(log).toHaveBeenLastCalledWith(expect.stringContaining('demo seed skipped'), 'Seed');
      expect(JSON.stringify(log.mock.calls)).not.toContain('test-only');
    } finally {
      log.mockRestore();
      if (originalPassword === undefined) {
        delete process.env.DEMO_SEED_PASSWORD;
      } else {
        process.env.DEMO_SEED_PASSWORD = originalPassword;
      }
      await startDatabase.destroy();
    }
  });

  it('reuses an existing ingredient with a different name case', async () => {
    const variantDatabase = await createTestDatabase('seed_case_variant');

    try {
      const service = new DatabaseService(variantDatabase.db);
      const audit = new AuditService();
      const variantInventory = new InventoryService(service, audit);
      const variantRecipes = new RecipesService(service, audit);

      const existingTomato = await variantDatabase.db
        .insertInto('ingredients')
        .values({
          name: 'tomato',
          unit: 'g',
          low_stock_threshold: '200',
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      await seedDemoData(
        variantDatabase.db,
        variantInventory,
        variantRecipes,
        password,
      );

      const ingredients = await variantDatabase.db
        .selectFrom('ingredients')
        .select(['id', 'name'])
        .execute();

      expect(ingredients).toEqual([
        { id: existingTomato.id, name: 'tomato' },
      ]);

      const stock = await variantDatabase.db
        .selectFrom('inventory')
        .selectAll()
        .execute();

      expect(stock).toHaveLength(1);
      expect(stock[0].ingredient_id).toBe(existingTomato.id);
      expect(Number(stock[0].on_hand)).toBe(0);
      expect(Number(stock[0].reserved)).toBe(0);

      const lines = await variantDatabase.db
        .selectFrom('recipe_lines')
        .select(['ingredient_id', 'quantity'])
        .execute();

      expect(lines).toHaveLength(1);
      expect(lines[0].ingredient_id).toBe(existingTomato.id);
      expect(Number(lines[0].quantity)).toBe(300);

      await seedDemoData(
        variantDatabase.db,
        variantInventory,
        variantRecipes,
        password,
      );

      expect(await variantDatabase.db
        .selectFrom('ingredients')
        .selectAll()
        .execute()).toHaveLength(1);

      expect(await variantDatabase.db
        .selectFrom('recipes')
        .selectAll()
        .execute()).toHaveLength(1);
    } finally {
      await variantDatabase.destroy();
    }
  });

  it('creates the demo menu item when the former fixed UUID is already used', async () => {
    const collisionDatabase = await createTestDatabase('seed_uuid_collision');

    try {
      const service = new DatabaseService(collisionDatabase.db);
      const audit = new AuditService();
      const collisionInventory = new InventoryService(service, audit);
      const collisionRecipes = new RecipesService(service, audit);

      const occupiedId = 'a0b948fb-ace0-4c62-9879-1d4ebf55ed8b';

      await collisionDatabase.db
        .insertInto('menu_items')
        .values({
          id: occupiedId,
          name: 'Existing Menu Item',
          description: null,
          price: '50.00',
        })
        .execute();

      await seedDemoData(
        collisionDatabase.db,
        collisionInventory,
        collisionRecipes,
        password,
      );

      const existing = await collisionDatabase.db
        .selectFrom('menu_items')
        .select(['id', 'name'])
        .where('id', '=', occupiedId)
        .executeTakeFirstOrThrow();

      expect(existing.name).toBe('Existing Menu Item');

      const demo = await collisionDatabase.db
        .selectFrom('menu_items')
        .select('id')
        .where('name', '=', 'Tomato Soup')
        .executeTakeFirstOrThrow();

      expect(demo.id).not.toBe(occupiedId);

      await seedDemoData(
        collisionDatabase.db,
        collisionInventory,
        collisionRecipes,
        password,
      );

      expect(await collisionDatabase.db
        .selectFrom('menu_items')
        .selectAll()
        .execute()).toHaveLength(2);

      const repeatedDemo = await collisionDatabase.db
        .selectFrom('menu_items')
        .select('id')
        .where('name', '=', 'Tomato Soup')
        .executeTakeFirstOrThrow();

      expect(repeatedDemo.id).toBe(demo.id);

      expect(await collisionDatabase.db
        .selectFrom('recipes')
        .selectAll()
        .execute()).toHaveLength(1);
    } finally {
      await collisionDatabase.destroy();
    }
  });

  it('preserves existing opening stock when rerun', async () => {
    const tomato = await database.db
      .selectFrom('ingredients')
      .select('id')
      .where('name', '=', 'Tomato')
      .executeTakeFirstOrThrow();

    const manager = await database.db
      .selectFrom('users')
      .select('id')
      .where('username', '=', 'demo_manager')
      .executeTakeFirstOrThrow();

    await inventory.adjustStock({
      ingredientId: tomato.id,
      quantityDelta: 1000,
      reason: 'INITIAL_STOCK',
    }, manager.id);

    await seedDemoData(database.db, inventory, recipes, password);

    const stock = await database.db
      .selectFrom('inventory')
      .selectAll()
      .where('ingredient_id', '=', tomato.id)
      .executeTakeFirstOrThrow();

    expect(Number(stock.on_hand)).toBe(1000);
    expect(Number(stock.reserved)).toBe(0);
    expect(Number(stock.available)).toBe(1000);

    expect(await database.db
      .selectFrom('stock_movements')
      .selectAll()
      .execute()).toHaveLength(1);
  });
});
