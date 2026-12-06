import { AuditService } from '../../src/audit/audit.service';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { seedDemoData } from '../../src/seed/seed';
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
