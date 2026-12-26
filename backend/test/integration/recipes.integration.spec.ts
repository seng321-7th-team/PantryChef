import { randomUUID } from 'node:crypto';
import { AuditService } from '../../src/audit/audit.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import type { RecipeInput } from '../../src/catalog/recipes/recipe.types';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import { DatabaseService } from '../../src/database/database.service';
import { insertIngredient, insertMenuItem, insertOrderItem, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The Problem Details a call fails with; fails the test if it succeeds or throws something else. */
async function problemOf(call: Promise<unknown>): Promise<ProblemDetails> {
  try {
    await call;
  } catch (error) {
    if (error instanceof ProblemException) {
      return error.toProblem();
    }
    throw error;
  }
  throw new Error('expected a ProblemException');
}

describeWithDatabase('RecipesService on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let recipes: RecipesService;
  let manager: string;

  beforeAll(async () => {
    database = await createTestDatabase('recipes');
    recipes = new RecipesService(new DatabaseService(database.db), new AuditService());
    manager = await insertUser(database.db, 'MANAGER');
  });

  afterAll(async () => {
    await database.destroy();
  });

  /** Runs createFirstVersion in its own transaction, as POST /menu-items will. */
  function createFirstVersion(menuItemId: string, input: RecipeInput) {
    return database.db.transaction().execute((tx) => recipes.createFirstVersion(tx, menuItemId, input, manager));
  }

  /** A menu item with recipe version 1 made of the given lines. */
  async function menuItemWithRecipe(input: RecipeInput, fixture: { name?: string; active?: boolean } = {}) {
    const menuItemId = await insertMenuItem(database.db, fixture);
    await createFirstVersion(menuItemId, input);
    return menuItemId;
  }

  function versionsOf(menuItemId: string) {
    return database.db
      .selectFrom('recipes')
      .select(['version', 'is_current'])
      .where('menu_item_id', '=', menuItemId)
      .orderBy('version')
      .execute();
  }

  describe('createFirstVersion', () => {
    it('saves version 1 as the current recipe and returns it in the API shape', async () => {
      const flour = await insertIngredient(database.db, { name: 'Flour (create)', unit: 'g' });
      const egg = await insertIngredient(database.db, { name: 'Egg (create)', unit: 'piece' });
      const menuItemId = await insertMenuItem(database.db, { name: 'Pancake' });

      const recipe = await createFirstVersion(menuItemId, {
        lines: [
          { ingredientId: flour, quantity: 120.5 },
          { ingredientId: egg, quantity: 2 },
        ],
      });

      expect(recipe).toEqual({
        menuItemId,
        menuItemName: 'Pancake',
        version: 1,
        current: true,
        updatedBy: { id: manager, username: expect.stringMatching(/^user\.\d+$/), fullName: expect.any(String) },
        lines: [
          { ingredientId: egg, ingredientName: 'Egg (create)', unit: 'piece', quantity: 2 },
          { ingredientId: flour, ingredientName: 'Flour (create)', unit: 'g', quantity: 120.5 },
        ],
        updatedAt: expect.stringMatching(ISO_TIME),
      });
      expect(await versionsOf(menuItemId)).toEqual([{ version: 1, is_current: true }]);
    });

    it('accepts menu item and ingredient IDs in upper case and returns them in lower case', async () => {
      const ingredient = await insertIngredient(database.db);
      const menuItemId = await insertMenuItem(database.db);

      const recipe = await createFirstVersion(menuItemId.toUpperCase(), {
        lines: [{ ingredientId: ingredient.toUpperCase(), quantity: 1 }],
      });

      expect(recipe).toMatchObject({ menuItemId, version: 1, lines: [{ ingredientId: ingredient }] });
      expect(await versionsOf(menuItemId)).toEqual([{ version: 1, is_current: true }]);
    });

    it('rejects an inactive or unknown ingredient with 422 INGREDIENT_INACTIVE and saves nothing', async () => {
      const active = await insertIngredient(database.db);
      const inactive = await insertIngredient(database.db, { active: false });
      const unknown = randomUUID();
      const menuItemId = await insertMenuItem(database.db);

      const problem = await problemOf(
        createFirstVersion(menuItemId, {
          lines: [
            { ingredientId: active, quantity: 1 },
            { ingredientId: inactive, quantity: 1 },
            { ingredientId: unknown, quantity: 1 },
          ],
        }),
      );

      expect(problem).toMatchObject({ status: 422, code: 'INGREDIENT_INACTIVE' });
      expect(problem.detail).toContain(inactive);
      expect(problem.detail).toContain(unknown);
      expect(problem.detail).not.toContain(active);
      expect(await versionsOf(menuItemId)).toEqual([]);
    });

    it('rejects empty lines and a repeated ingredient (in any letter case) with 422 VALIDATION_FAILED', async () => {
      const ingredient = await insertIngredient(database.db);
      const menuItemId = await insertMenuItem(database.db);

      expect(await problemOf(createFirstVersion(menuItemId, { lines: [] }))).toMatchObject({
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'lines', message: expect.any(String) }],
      });
      expect(
        await problemOf(
          createFirstVersion(menuItemId, {
            lines: [
              { ingredientId: ingredient, quantity: 1 },
              { ingredientId: ingredient.toUpperCase(), quantity: 2 },
            ],
          }),
        ),
      ).toMatchObject({
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'lines', message: expect.stringContaining('lines[1] repeats lines[0]') }],
      });
      expect(await versionsOf(menuItemId)).toEqual([]);
    });
  });

  describe('replaceRecipe', () => {
    it('publishes a new current version, keeps the old one unchanged and audits the change', async () => {
      const oldIngredient = await insertIngredient(database.db, { name: 'Basil (replace)' });
      const newIngredient = await insertIngredient(database.db, { name: 'Parsley (replace)' });
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: oldIngredient, quantity: 5 }] });

      const recipe = await recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: newIngredient, quantity: 3 }] }, manager);

      expect(recipe).toMatchObject({
        version: 2,
        current: true,
        lines: [{ ingredientId: newIngredient, ingredientName: 'Parsley (replace)', quantity: 3 }],
      });
      const versions = await recipes.listRecipeVersions(menuItemId, { page: 1, size: 20 });
      expect(versions.items.map(({ version, current, lines }) => ({ version, current, lines: lines.map((l) => l.ingredientId) }))).toEqual([
        { version: 2, current: true, lines: [newIngredient] },
        { version: 1, current: false, lines: [oldIngredient] },
      ]);

      const audit = await database.db
        .selectFrom('audit_logs')
        .selectAll()
        .where('entity_id', '=', menuItemId)
        .execute();
      expect(audit).toEqual([
        expect.objectContaining({
          action: 'RECIPE_UPDATED',
          entity_type: 'MENU_ITEM',
          actor_id: manager,
          previous_status: null,
          reason: null,
          details: { previousVersion: 1, version: 2 },
        }),
      ]);
    });

    it('leaves existing order items on the version they were ordered with (ADR-007)', async () => {
      const waiter = await insertUser(database.db, 'WAITER');
      const ingredient = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: ingredient, quantity: 1 }] });
      const orderItemId = await insertOrderItem(database.db, menuItemId, 1, waiter);

      await recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: ingredient, quantity: 2 }] }, manager);

      const item = await database.db
        .selectFrom('order_items')
        .select('recipe_version')
        .where('id', '=', orderItemId)
        .executeTakeFirstOrThrow();
      expect(item.recipe_version).toBe(1);
      const lines = await database.db
        .selectFrom('recipe_lines')
        .select(['recipe_version', 'quantity'])
        .where('menu_item_id', '=', menuItemId)
        .orderBy('recipe_version')
        .execute();
      expect(lines).toEqual([
        { recipe_version: 1, quantity: '1' },
        { recipe_version: 2, quantity: '2' },
      ]);
    });

    it('accepts menu item and ingredient IDs in upper case and returns them in lower case', async () => {
      const first = await insertIngredient(database.db);
      const second = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: first, quantity: 1 }] });

      const recipe = await recipes.replaceRecipe(
        menuItemId.toUpperCase(),
        { lines: [{ ingredientId: second.toUpperCase(), quantity: 2 }] },
        manager,
      );

      expect(recipe).toMatchObject({ menuItemId, version: 2, current: true, lines: [{ ingredientId: second }] });
      expect(await versionsOf(menuItemId)).toEqual([
        { version: 1, is_current: false },
        { version: 2, is_current: true },
      ]);
      const audit = await database.db.selectFrom('audit_logs').select('action').where('entity_id', '=', menuItemId).execute();
      expect(audit).toEqual([{ action: 'RECIPE_UPDATED' }]);
    });

    it('returns 404 for an unknown menu item', async () => {
      const ingredient = await insertIngredient(database.db);

      expect(
        await problemOf(recipes.replaceRecipe(randomUUID(), { lines: [{ ingredientId: ingredient, quantity: 1 }] }, manager)),
      ).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    });

    it('rejects an inactive ingredient without writing a version or an audit entry', async () => {
      const active = await insertIngredient(database.db);
      const inactive = await insertIngredient(database.db, { active: false });
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: active, quantity: 1 }] });

      expect(
        await problemOf(recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: inactive, quantity: 1 }] }, manager)),
      ).toMatchObject({ status: 422, code: 'INGREDIENT_INACTIVE' });

      expect(await versionsOf(menuItemId)).toEqual([{ version: 1, is_current: true }]);
      const audit = await database.db.selectFrom('audit_logs').select('id').where('entity_id', '=', menuItemId).execute();
      expect(audit).toEqual([]);
    });

    it('keeps an old version whose ingredient was deactivated later', async () => {
      const retired = await insertIngredient(database.db, { name: 'Retired (old version)' });
      const replacement = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: retired, quantity: 1 }] });
      await database.db.updateTable('ingredients').set({ active: false }).where('id', '=', retired).execute();

      await recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: replacement, quantity: 1 }] }, manager);

      const versions = await recipes.listRecipeVersions(menuItemId, { page: 1, size: 20 });
      expect(versions.items[1]).toMatchObject({
        version: 1,
        current: false,
        lines: [{ ingredientId: retired, ingredientName: 'Retired (old version)' }],
      });
      expect((await recipes.getCurrentRecipe(menuItemId)).version).toBe(2);
    });

    it('publishes nothing when the lines equal the current version, in any line order and letter case', async () => {
      const flour = await insertIngredient(database.db);
      const milk = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({
        lines: [
          { ingredientId: flour, quantity: 0.1 },
          { ingredientId: milk, quantity: 120.5 },
        ],
      });
      const before = await recipes.getCurrentRecipe(menuItemId);

      const same = await recipes.replaceRecipe(
        menuItemId.toUpperCase(),
        {
          lines: [
            { ingredientId: milk.toUpperCase(), quantity: 120.5 },
            { ingredientId: flour, quantity: 0.1 },
          ],
        },
        await insertUser(database.db, 'MANAGER'),
      );

      expect(same).toEqual(before);
      expect(await versionsOf(menuItemId)).toEqual([{ version: 1, is_current: true }]);
      const audit = await database.db.selectFrom('audit_logs').select('id').where('entity_id', '=', menuItemId).execute();
      expect(audit).toEqual([]);
    });

    it('publishes a version for any difference: a quantity, a line less, a line more, another ingredient', async () => {
      const [a, b, c] = [
        await insertIngredient(database.db),
        await insertIngredient(database.db),
        await insertIngredient(database.db),
      ];
      const menuItemId = await menuItemWithRecipe({
        lines: [
          { ingredientId: a, quantity: 1 },
          { ingredientId: b, quantity: 2 },
        ],
      });
      const put = async (...lines: Array<[string, number]>) =>
        (await recipes.replaceRecipe(menuItemId, { lines: lines.map(([ingredientId, quantity]) => ({ ingredientId, quantity })) }, manager))
          .version;

      expect(await put([a, 1], [b, 2.001])).toBe(2);
      expect(await put([a, 1])).toBe(3);
      expect(await put([a, 1], [b, 2])).toBe(4);
      expect(await put([a, 1], [c, 2])).toBe(5);
      // Equal to the old version 4, but not to the current one.
      expect(await put([a, 1], [b, 2])).toBe(6);
      expect(await put([b, 2], [a, 1])).toBe(6);
    });

    it('returns the current version for equal lines even if an ingredient was deactivated since', async () => {
      const retired = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: retired, quantity: 1 }] });
      await database.db.updateTable('ingredients').set({ active: false }).where('id', '=', retired).execute();

      expect(
        await recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: retired, quantity: 1 }] }, manager),
      ).toMatchObject({ version: 1, current: true });
      expect(
        await problemOf(recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: retired, quantity: 2 }] }, manager)),
      ).toMatchObject({ status: 422, code: 'INGREDIENT_INACTIVE' });
      expect(await versionsOf(menuItemId)).toEqual([{ version: 1, is_current: true }]);
    });

    it('publishes one version for two equal requests at the same time', async () => {
      const first = await insertIngredient(database.db);
      const second = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: first, quantity: 1 }] });
      const input = { lines: [{ ingredientId: second, quantity: 1 }] };

      const results = await Promise.all([
        recipes.replaceRecipe(menuItemId, input, manager),
        recipes.replaceRecipe(menuItemId, input, manager),
      ]);

      expect(results.map((recipe) => recipe.version)).toEqual([2, 2]);
      expect(await versionsOf(menuItemId)).toEqual([
        { version: 1, is_current: false },
        { version: 2, is_current: true },
      ]);
    });

    it('runs two changes of the same recipe one after the other', async () => {
      const first = await insertIngredient(database.db);
      const second = await insertIngredient(database.db);
      const third = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: first, quantity: 1 }] });

      const results = await Promise.all([
        recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: second, quantity: 1 }] }, manager),
        recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: third, quantity: 1 }] }, manager),
      ]);

      expect(results.map((recipe) => recipe.version).sort()).toEqual([2, 3]);
      expect(await versionsOf(menuItemId)).toEqual([
        { version: 1, is_current: false },
        { version: 2, is_current: false },
        { version: 3, is_current: true },
      ]);
    });
  });

  describe('reads', () => {
    it('returns 404 for the current recipe of an unknown menu item', async () => {
      expect(await problemOf(recipes.getCurrentRecipe(randomUUID()))).toMatchObject({
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
      });
    });

    it('lists current recipes by menu item name, filtered by ingredient, a page at a time', async () => {
      const shared = await insertIngredient(database.db);
      const other = await insertIngredient(database.db);
      const listB = await menuItemWithRecipe({ lines: [{ ingredientId: shared, quantity: 1 }] }, { name: 'List B' });
      const listA = await menuItemWithRecipe({ lines: [{ ingredientId: shared, quantity: 1 }] }, { name: 'List A' });
      // Used the ingredient only in version 1, so it no longer matches the filter.
      const listC = await menuItemWithRecipe({ lines: [{ ingredientId: shared, quantity: 1 }] }, { name: 'List C' });
      await recipes.replaceRecipe(listC, { lines: [{ ingredientId: other, quantity: 1 }] }, manager);

      const first = await recipes.listCurrentRecipes({ page: 1, size: 1, ingredientId: shared });
      const second = await recipes.listCurrentRecipes({ page: 2, size: 1, ingredientId: shared });
      const third = await recipes.listCurrentRecipes({ page: 3, size: 1, ingredientId: shared });

      expect(first.items.map((recipe) => recipe.menuItemId)).toEqual([listA]);
      expect(second.items.map((recipe) => recipe.menuItemId)).toEqual([listB]);
      expect(third.items).toEqual([]);
      expect(first.page).toEqual({ number: 1, size: 1, totalItems: 2, totalPages: 2 });
      expect(first.items[0].current).toBe(true);
    });

    it('lists all current recipes without a filter', async () => {
      const all = await recipes.listCurrentRecipes({ page: 1, size: 100 });
      const currentCount = await database.db
        .selectFrom('recipes')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('is_current', '=', true)
        .executeTakeFirstOrThrow();

      expect(all.page.totalItems).toBe(Number(currentCount.n));
      expect(all.items.every((recipe) => recipe.current)).toBe(true);
    });

    it('lists versions newest first, a page at a time, and returns 404 for an unknown menu item', async () => {
      const ingredient = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: ingredient, quantity: 1 }] });
      await recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: ingredient, quantity: 2 }] }, manager);

      const page2 = await recipes.listRecipeVersions(menuItemId, { page: 2, size: 1 });

      expect(page2.items.map((recipe) => recipe.version)).toEqual([1]);
      expect(page2.page).toEqual({ number: 2, size: 1, totalItems: 2, totalPages: 2 });
      expect(await problemOf(recipes.listRecipeVersions(randomUUID(), { page: 1, size: 20 }))).toMatchObject({
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
      });
    });
  });

  describe('getAvailablePortions', () => {
    it('is the smallest floor(available / quantity) over the lines, with exact decimals', async () => {
      // 0.3 / 0.1 is 2.9999999999999996 in floating point, but exactly 3 in numeric.
      const basil = await insertIngredient(database.db, { onHand: '0.3' });
      // available = 10 - 5 = 5, and 5 / 2 = 2.5
      const cheese = await insertIngredient(database.db, { onHand: 10, reserved: 5 });
      const onlyBasil = await menuItemWithRecipe({ lines: [{ ingredientId: basil, quantity: 0.1 }] });
      const both = await menuItemWithRecipe({
        lines: [
          { ingredientId: basil, quantity: 0.1 },
          { ingredientId: cheese, quantity: 2 },
        ],
      });

      const portions = await recipes.getAvailablePortions([onlyBasil, both]);

      expect(portions).toEqual(
        new Map([
          [onlyBasil, 3],
          [both, 2],
        ]),
      );
    });

    it('is 0 for an archived menu item, an inactive ingredient or no stock', async () => {
      const stocked = await insertIngredient(database.db, { onHand: 1000 });
      const empty = await insertIngredient(database.db, { onHand: 0 });
      const retired = await insertIngredient(database.db, { onHand: 1000 });
      const archived = await menuItemWithRecipe({ lines: [{ ingredientId: stocked, quantity: 1 }] }, { active: false });
      const withRetired = await menuItemWithRecipe({
        lines: [
          { ingredientId: stocked, quantity: 1 },
          { ingredientId: retired, quantity: 1 },
        ],
      });
      await database.db.updateTable('ingredients').set({ active: false }).where('id', '=', retired).execute();
      const outOfStock = await menuItemWithRecipe({ lines: [{ ingredientId: empty, quantity: 1 }] });

      expect(await recipes.getAvailablePortions([archived, withRetired, outOfStock])).toEqual(
        new Map([
          [archived, 0],
          [withRetired, 0],
          [outOfStock, 0],
        ]),
      );
    });

    it('counts a repeated id once (in any letter case), returns an empty map for no ids and 404 for an unknown id', async () => {
      const ingredient = await insertIngredient(database.db, { onHand: 7 });
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: ingredient, quantity: 1 }] });
      const withoutRecipe = await insertMenuItem(database.db);

      expect(await recipes.getAvailablePortions([menuItemId, menuItemId.toUpperCase()])).toEqual(new Map([[menuItemId, 7]]));
      expect(await recipes.getAvailablePortions([])).toEqual(new Map());

      const unknown = randomUUID();
      const notFound = await problemOf(recipes.getAvailablePortions([menuItemId, unknown]));
      expect(notFound).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      expect(notFound.detail).toContain(unknown);
      expect(await problemOf(recipes.getAvailablePortions([withoutRecipe]))).toMatchObject({
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
      });
    });

    it('sees a recipe the caller has not committed yet when it gets the transaction', async () => {
      const ingredient = await insertIngredient(database.db, { onHand: 9 });
      let menuItemId = '';

      await expect(
        database.db.transaction().execute(async (tx) => {
          const row = await tx
            .insertInto('menu_items')
            .values({ name: 'Uncommitted', price: '10.00' })
            .returning('id')
            .executeTakeFirstOrThrow();
          menuItemId = row.id;
          await recipes.createFirstVersion(tx, menuItemId, { lines: [{ ingredientId: ingredient, quantity: 3 }] }, manager);

          expect(await recipes.getAvailablePortions([menuItemId], tx)).toEqual(new Map([[menuItemId, 3]]));
          throw new Error('roll back');
        }),
      ).rejects.toThrow('roll back');

      expect(await problemOf(recipes.getAvailablePortions([menuItemId]))).toMatchObject({ status: 404 });
    });
  });

  describe('getCurrentRecipesForOrder', () => {
    function recipesForOrder(menuItemIds: readonly string[]) {
      return database.db.transaction().execute((tx) => recipes.getCurrentRecipesForOrder(tx, menuItemIds));
    }

    it('returns the current version of each menu item with exact quantities, in ingredient id order', async () => {
      const [first, second] = [await insertIngredient(database.db), await insertIngredient(database.db)].sort();
      const changed = await menuItemWithRecipe({ lines: [{ ingredientId: first, quantity: 5 }] });
      await recipes.replaceRecipe(
        changed,
        {
          lines: [
            { ingredientId: second, quantity: 2 },
            { ingredientId: first, quantity: 0.1 },
          ],
        },
        manager,
      );
      const unchanged = await menuItemWithRecipe({ lines: [{ ingredientId: second, quantity: 120.5 }] });

      expect(await recipesForOrder([changed, unchanged])).toEqual(
        new Map([
          [
            changed,
            {
              version: 2,
              lines: [
                { ingredientId: first, quantity: '0.1' },
                { ingredientId: second, quantity: '2' },
              ],
            },
          ],
          [unchanged, { version: 1, lines: [{ ingredientId: second, quantity: '120.5' }] }],
        ]),
      );
    });

    it('leaves out unknown menu items and ones without a recipe, and accepts repeated and upper-case ids', async () => {
      const ingredient = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: ingredient, quantity: 1 }] });
      const withoutRecipe = await insertMenuItem(database.db);

      const found = await recipesForOrder([menuItemId.toUpperCase(), menuItemId, withoutRecipe, randomUUID()]);

      expect(found).toEqual(new Map([[menuItemId, { version: 1, lines: [{ ingredientId: ingredient, quantity: '1' }] }]]));
      expect(await recipesForOrder([])).toEqual(new Map());
    });

    it('keeps the recipe unchanged while the order transaction holds FOR SHARE on the menu item', async () => {
      const ingredient = await insertIngredient(database.db);
      const menuItemId = await menuItemWithRecipe({ lines: [{ ingredientId: ingredient, quantity: 1 }] });
      let change: Promise<unknown> | undefined;

      await database.db.transaction().execute(async (tx) => {
        await tx.selectFrom('menu_items').select('id').where('id', '=', menuItemId).forShare().execute();
        change = recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId: ingredient, quantity: 2 }] }, manager);
        // Long enough for replaceRecipe to finish if nothing made it wait.
        await new Promise((resolve) => setTimeout(resolve, 200));

        expect((await recipes.getCurrentRecipesForOrder(tx, [menuItemId])).get(menuItemId)?.version).toBe(1);
      });
      await change;

      expect((await recipesForOrder([menuItemId])).get(menuItemId)?.version).toBe(2);
    });
  });
});
