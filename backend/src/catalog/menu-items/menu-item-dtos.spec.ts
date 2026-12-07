import { ProblemException, type ProblemDetails } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { CreateMenuItemDto } from './create-menu-item.dto';
import { ListMenuItemsQueryDto } from './list-menu-items-query.dto';
import { MenuItemIdParamsDto } from './menu-item-id-params.dto';

const INGREDIENT = '3f2b8c1e-6a4d-4e7f-9b2c-1d0e5f6a7b8c';
const TAB = String.fromCharCode(9);

const body = (overrides: Record<string, unknown> = {}) => ({
  name: 'Margherita',
  price: 180.5,
  recipe: { lines: [{ ingredientId: INGREDIENT, quantity: 120 }] },
  ...overrides,
});

function validate(value: unknown, metatype: new () => object, type: 'body' | 'query' | 'param' = 'body') {
  return createValidationPipe().transform(value, { type, metatype });
}

async function problemOf(value: unknown, metatype: new () => object, type: 'body' | 'query' | 'param' = 'body'): Promise<ProblemDetails> {
  try {
    await validate(value, metatype, type);
  } catch (error) {
    if (error instanceof ProblemException) return error.toProblem();
    throw error;
  }
  throw new Error('expected a validation problem');
}

const fields = (problem: ProblemDetails) => [...new Set(problem.errors?.map((error) => error.field))];

describe('CreateMenuItemDto', () => {
  it('accepts the contract body and trims the name', async () => {
    const dto = (await validate(body({ name: `  Margherita ${TAB}`, description: ' Classic ' }), CreateMenuItemDto)) as CreateMenuItemDto;

    expect(dto).toBeInstanceOf(CreateMenuItemDto);
    expect(dto.name).toBe('Margherita');
    expect(dto.description).toBe(' Classic ');
    expect(dto.recipe.lines[0]).toMatchObject({ ingredientId: INGREDIENT, quantity: 120 });
  });

  it('answers 422 on an undeclared body field (additionalProperties: false)', async () => {
    const problem = await problemOf(body({ extra: true }), CreateMenuItemDto);
    expect(problem.status).toBe(422);
    expect(fields(problem)).toEqual(['extra']);
  });

  it.each(['', '   ', `${TAB} `])('answers 422 on name for the blank name %j', async (name) => {
    const problem = await problemOf(body({ name }), CreateMenuItemDto);
    expect(problem.status).toBe(422);
    expect(fields(problem)).toEqual(['name']);
  });

  it('counts the name and description in characters after trimming the name', async () => {
    expect(await validate(body({ name: ` ${'a'.repeat(100)} `, description: 'd'.repeat(500) }), CreateMenuItemDto)).toBeDefined();
    expect(fields(await problemOf(body({ name: 'a'.repeat(101) }), CreateMenuItemDto))).toEqual(['name']);
    expect(fields(await problemOf(body({ description: 'd'.repeat(501) }), CreateMenuItemDto))).toEqual(['description']);
  });

  it.each([
    ['negative', -0.01],
    ['three decimals', 1.005],
    ['1e-7 (no "." in its string form)', 1e-7],
    ['a string', '180'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['missing', undefined],
  ])('answers 422 on price for %s', async (_case, price) => {
    const problem = await problemOf(body({ price }), CreateMenuItemDto);
    expect(problem.status).toBe(422);
    expect(fields(problem)).toEqual(['price']);
  });

  it.each([0, 0.01, 0.07, 12.34, 1e-2, 9999999999.99])('accepts the price %p', async (price) => {
    await expect(validate(body({ price }), CreateMenuItemDto)).resolves.toMatchObject({ price });
  });

  it.each([
    ['one cent above the maximum', 10000000000],
    ['far above the maximum', 1e21],
  ])('answers 422 VALIDATION_FAILED on price for %s (numeric(12,2) holds at most 9999999999.99)', async (_case, price) => {
    const problem = await problemOf(body({ price }), CreateMenuItemDto);
    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
    expect(fields(problem)).toEqual(['price']);
    expect(problem.errors?.map((error) => error.message)).toContain('price must be at most 9999999999.99');
  });

  describe.each([
    ['description', 'A classic', 42],
    ['active', false, 'true'],
  ] as const)('optional %s', (field, valid, wrongType) => {
    it('may be left out', async () => {
      const dto = (await validate(body(), CreateMenuItemDto)) as Record<string, unknown>;
      expect(dto[field]).toBeUndefined();
    });

    it('accepts a valid value', async () => {
      await expect(validate(body({ [field]: valid }), CreateMenuItemDto)).resolves.toMatchObject({ [field]: valid });
    });

    it.each([
      ['null', null],
      ['a wrong type', wrongType],
    ])('answers 422 for %s', async (_case, value) => {
      const problem = await problemOf(body({ [field]: value }), CreateMenuItemDto);
      expect(problem.status).toBe(422);
      expect(fields(problem)).toEqual([field]);
    });
  });

  // PostgreSQL rejects a NUL in text with 22021, which would become a 500 at the insert.
  it.each([
    ['name', { name: 'Pizza\0' }],
    ['name', { name: '\0' }],
    ['description', { description: 'Thin\0crust' }],
  ])('answers 422 VALIDATION_FAILED on %s for a NUL character', async (field, overrides) => {
    const problem = await problemOf(body(overrides), CreateMenuItemDto);
    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
    expect(fields(problem)).toEqual([field]);
  });

  it('requires the recipe: missing or null gives 422 on recipe', async () => {
    for (const recipe of [undefined, null]) {
      const problem = await problemOf(body({ recipe }), CreateMenuItemDto);
      expect(problem.status).toBe(422);
      expect(fields(problem)).toEqual(['recipe']);
    }
  });

  it('reports recipe errors under recipe.lines', async () => {
    expect(fields(await problemOf(body({ recipe: { lines: [] } }), CreateMenuItemDto))).toEqual(['recipe.lines']);
    expect(
      fields(await problemOf(body({ recipe: { lines: [{ ingredientId: 'nope', quantity: 0 }] } }), CreateMenuItemDto)),
    ).toEqual(['recipe.lines[0].ingredientId', 'recipe.lines[0].quantity']);
  });
});

describe('ListMenuItemsQueryDto', () => {
  it('uses the defaults and parses page, size and active', async () => {
    expect(await validate({}, ListMenuItemsQueryDto, 'query')).toMatchObject({ page: 1, size: 20 });
    expect(await validate({ page: '2', size: '50', active: 'false', search: 'piz' }, ListMenuItemsQueryDto, 'query')).toMatchObject({
      page: 2,
      size: 50,
      active: false,
      search: 'piz',
    });
  });

  it('answers 400 for values that are not exact', async () => {
    const problem = await problemOf({ page: '0', size: '101', active: 'yes', search: 's'.repeat(101) }, ListMenuItemsQueryDto, 'query');
    expect(problem.status).toBe(400);
    expect(fields(problem).sort()).toEqual(['active', 'page', 'search', 'size']);
  });

  it.each(['a\0', '\0'])('answers 400 VALIDATION_FAILED on search for a NUL character (%j)', async (search) => {
    const problem = await problemOf({ search }, ListMenuItemsQueryDto, 'query');
    expect(problem).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(fields(problem)).toEqual(['search']);
  });
});

describe('MenuItemIdParamsDto', () => {
  it('accepts a UUID and answers 400 otherwise', async () => {
    await expect(validate({ menuItemId: INGREDIENT }, MenuItemIdParamsDto, 'param')).resolves.toBeDefined();
    expect((await problemOf({ menuItemId: 'nope' }, MenuItemIdParamsDto, 'param')).status).toBe(400);
  });
});
