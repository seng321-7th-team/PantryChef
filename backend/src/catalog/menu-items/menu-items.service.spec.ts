import { HttpStatus } from '@nestjs/common';
import { scriptedKysely } from '../../../test/support/scripted-kysely';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import type { RecipesService } from '../recipes/recipes.service';
import type { MenuItemRow } from './menu-item.mapper';
import { escapeLike, MenuItemsService } from './menu-items.service';

// Simulated database (scripted Kysely driver) and a stubbed RecipesService: these tests check the
// order of the steps, the transaction handling and the mapping, not how PostgreSQL runs the SQL.
// The real behavior is covered by test/integration/menu-items.integration.spec.ts.

const ID = '6a1f0c3e-2b4d-4c5e-8f9a-0b1c2d3e4f50';
const ACTOR = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const CREATED = new Date('2026-12-02T10:00:00.000Z');
const RECIPE = { lines: [{ ingredientId: '3f2b8c1e-6a4d-4e7f-9b2c-1d0e5f6a7b8c', quantity: 120 }] };

function row(overrides: Partial<MenuItemRow> = {}): MenuItemRow {
  return {
    id: ID,
    name: 'Margherita',
    description: null,
    price: '180.50',
    active: true,
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

type Recipes = Pick<RecipesService, 'createFirstVersion' | 'getAvailablePortions'>;

function setup(overrides: Partial<Recipes> = {}) {
  const { db, driver } = scriptedKysely();
  const recipes = {
    createFirstVersion: jest.fn<ReturnType<Recipes['createFirstVersion']>, Parameters<Recipes['createFirstVersion']>>((...args) => {
      driver.events.push('createFirstVersion');
      return overrides.createFirstVersion ? overrides.createFirstVersion(...args) : Promise.resolve({} as never);
    }),
    getAvailablePortions: jest.fn<ReturnType<Recipes['getAvailablePortions']>, Parameters<Recipes['getAvailablePortions']>>(
      (ids, tx) => {
        driver.events.push('getAvailablePortions');
        return overrides.getAvailablePortions
          ? overrides.getAvailablePortions(ids, tx)
          : Promise.resolve(new Map(ids.map((id): [string, number] => [id.toLowerCase(), 7])));
      },
    ),
  };
  const service = new MenuItemsService(new DatabaseService(db), recipes);
  return { driver, recipes, service };
}

async function problemOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ProblemException);
  return (error as ProblemException).toProblem();
}

describe('MenuItemsService.createMenuItem', () => {
  it('inserts the menu item, creates recipe version 1 and reads the portions, all in one transaction', async () => {
    const { driver, recipes, service } = setup();
    driver.answer([row({ description: 'Classic' })]);

    const created = await service.createMenuItem({ name: '  Margherita ', description: 'Classic', price: 180.5, recipe: RECIPE }, ACTOR);

    expect(created).toEqual({
      id: ID,
      name: 'Margherita',
      description: 'Classic',
      price: 180.5,
      active: true,
      availablePortions: 7,
      createdAt: '2026-12-02T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    });
    expect(driver.queries[0]).toEqual({
      sql: 'insert into "menu_items" ("name", "description", "price", "active") values ($1, $2, $3, $4) returning *',
      parameters: ['Margherita', 'Classic', 180.5, true],
    });
    expect(driver.events).toEqual(['begin', 'query', 'createFirstVersion', 'getAvailablePortions', 'commit']);

    const [tx, menuItemId, recipe, actorId] = recipes.createFirstVersion.mock.calls[0];
    expect(tx.isTransaction).toBe(true);
    expect([menuItemId, recipe, actorId]).toEqual([ID, RECIPE, ACTOR]);
    const [ids, portionsTx] = recipes.getAvailablePortions.mock.calls[0];
    expect(ids).toEqual([ID]);
    expect(portionsTx).toBe(tx);
  });

  it('stores no description as null, leaves it out of the answer and honours active: false', async () => {
    const { driver, service } = setup();
    driver.answer([row({ active: false })]);

    const created = await service.createMenuItem({ name: 'Margherita', price: 0, active: false, recipe: RECIPE }, ACTOR);

    expect(driver.queries[0].parameters).toEqual(['Margherita', null, 0, false]);
    expect(created).not.toHaveProperty('description');
    expect(created.active).toBe(false);
  });

  it('rolls back the menu item when the recipe is rejected', async () => {
    const inactive = new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.INGREDIENT_INACTIVE, 'Ingredient inactive');
    const { driver, recipes, service } = setup({ createFirstVersion: () => Promise.reject(inactive) });
    driver.answer([row()]);

    await expect(service.createMenuItem({ name: 'Margherita', price: 1, recipe: RECIPE }, ACTOR)).rejects.toBe(inactive);
    expect(recipes.getAvailablePortions).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'query', 'createFirstVersion', 'rollback']);
  });

  it('rolls back when the portions cannot be read', async () => {
    const failure = new Error('portions failed');
    const { driver, service } = setup({ getAvailablePortions: () => Promise.reject(failure) });
    driver.answer([row()]);

    await expect(service.createMenuItem({ name: 'Margherita', price: 1, recipe: RECIPE }, ACTOR)).rejects.toBe(failure);
    expect(driver.events.at(-1)).toBe('rollback');
  });

  it.each([
    ['a blank name', { name: '  ', price: 1 }, 'name'],
    ['a negative price', { name: 'A', price: -1 }, 'price'],
    ['a NaN price', { name: 'A', price: Number.NaN }, 'price'],
    ['an infinite price', { name: 'A', price: Number.POSITIVE_INFINITY }, 'price'],
    ['a price with three decimals', { name: 'A', price: 1.005 }, 'price'],
    ['a price of 1e-7', { name: 'A', price: 1e-7 }, 'price'],
  ])('answers 422 for %s without a transaction', async (_case, input, field) => {
    const { driver, service } = setup();
    const problem = await problemOf(service.createMenuItem({ ...input, recipe: RECIPE }, ACTOR));
    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', errors: [{ field }] });
    expect(driver.events).toEqual([]);
  });

  it('answers 422 on price when the insert reports a numeric overflow, and rolls back', async () => {
    const { driver, recipes, service } = setup();
    driver.answer(Object.assign(new Error('numeric field overflow'), { code: '22003' }));

    const problem = await problemOf(service.createMenuItem({ name: 'A', price: 1e10, recipe: RECIPE }, ACTOR));

    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', errors: [{ field: 'price' }] });
    expect(recipes.createFirstVersion).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'query', 'rollback']);
  });

  it('passes on a numeric overflow from a later step unchanged, not as a price error', async () => {
    const overflow = Object.assign(new Error('numeric field overflow'), { code: '22003' });
    const { driver, service } = setup({ createFirstVersion: () => Promise.reject(overflow) });
    driver.answer([row()]);

    await expect(service.createMenuItem({ name: 'A', price: 1, recipe: RECIPE }, ACTOR)).rejects.toBe(overflow);
    expect(driver.events.at(-1)).toBe('rollback');
  });
});

describe('MenuItemsService.getMenuItem', () => {
  it('returns the menu item with its portions, and 404 for an unknown id', async () => {
    const { driver, recipes, service } = setup();
    driver.answer([row()], []);

    await expect(service.getMenuItem(ID.toUpperCase())).resolves.toMatchObject({ id: ID, availablePortions: 7 });
    expect(recipes.getAvailablePortions).toHaveBeenCalledWith([ID]);
    expect(await problemOf(service.getMenuItem(ID))).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
  });
});

describe('MenuItemsService.listMenuItems', () => {
  it('reads the portions of the page in one call and filters by search and active', async () => {
    const other = '7b2a1d4f-3c5e-4d6f-9a0b-1c2d3e4f5a61';
    const { driver, recipes, service } = setup();
    driver.answer([{ total: '3' }], [row(), row({ id: other, name: 'margherita bianca' })]);

    const page = await service.listMenuItems({ page: 1, size: 2, search: '50%_', active: true });

    expect(page.page).toEqual({ number: 1, size: 2, totalItems: 3, totalPages: 2 });
    expect(page.items.map((item) => item.id)).toEqual([ID, other]);
    expect(recipes.getAvailablePortions).toHaveBeenCalledTimes(1);
    expect(recipes.getAvailablePortions).toHaveBeenCalledWith([ID, other]);
    expect(driver.queries[1]).toEqual({
      sql: 'select * from "menu_items" where "name" ilike $1 and "active" = $2 order by lower(name), "name", "id" limit $3 offset $4',
      parameters: ['%50\\%\\_%', true, 2, 0],
    });
  });

  it('asks for no portions when the page is empty', async () => {
    const { driver, recipes, service } = setup();
    driver.answer([{ total: '0' }], []);

    await expect(service.listMenuItems({ page: 2, size: 20 })).resolves.toEqual({
      items: [],
      page: { number: 2, size: 20, totalItems: 0, totalPages: 0 },
    });
    expect(recipes.getAvailablePortions).not.toHaveBeenCalled();
  });
});

describe('escapeLike', () => {
  it('escapes %, _ and the escape character', () => {
    expect(escapeLike('a\\b%c_d')).toBe('a\\\\b\\%c\\_d');
  });
});
