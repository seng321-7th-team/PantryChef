import type { ArgumentMetadata } from '@nestjs/common';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemDetails, ProblemException } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { CreateIngredientDto } from './create-ingredient.dto';
import { IngredientIdParamsDto } from './ingredient-id-params.dto';
import { ListIngredientsQueryDto } from './list-ingredients-query.dto';
import { UpdateIngredientDto } from './update-ingredient.dto';

// These tests run the DTOs through the application's ContractValidationPipe (body → 422,
// query/path → 400; an undeclared body field is rejected, an undeclared query parameter is
// dropped). No controller, HTTP server or database is involved.

type Metatype = ArgumentMetadata['metatype'];

async function accept(type: ArgumentMetadata['type'], metatype: Metatype, value: unknown): Promise<unknown> {
  return createValidationPipe().transform(value, { type, metatype });
}

async function reject(type: ArgumentMetadata['type'], metatype: Metatype, value: unknown): Promise<ProblemDetails> {
  const error: unknown = await accept(type, metatype, value).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ProblemException);
  return (error as ProblemException).toProblem();
}

const fields = (problem: ProblemDetails) => [...new Set((problem.errors ?? []).map((entry) => entry.field))];

const validCreate = { name: 'Bulgur', unit: 'g', lowStockThreshold: 2000 };

// Whitespace characters built from their code points, so the test source stays plain ASCII.
const TAB = String.fromCharCode(0x09);
const NEWLINE = String.fromCharCode(0x0a);
const NO_BREAK_SPACE = String.fromCharCode(0xa0);
// PostgreSQL text can't store it (22021), so the DTOs reject it before a query.
const NUL = String.fromCharCode(0x00);

describe('CreateIngredientDto (body of POST /ingredients)', () => {
  it('accepts a valid body', async () => {
    const dto = await accept('body', CreateIngredientDto, validCreate);
    expect(dto).toBeInstanceOf(CreateIngredientDto);
    expect(dto).toEqual({ name: 'Bulgur', unit: 'g', lowStockThreshold: 2000 });
  });

  it('returns 422 VALIDATION_FAILED naming each undeclared field (additionalProperties: false)', async () => {
    const problem = await reject('body', CreateIngredientDto, { ...validCreate, onHand: 50, active: false });
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem).sort()).toEqual(['active', 'onHand']);
  });

  it('returns 422 VALIDATION_FAILED with a field error for every missing required field', async () => {
    const problem = await reject('body', CreateIngredientDto, {});
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem).sort()).toEqual(['lowStockThreshold', 'name', 'unit']);
  });

  it('checks the name length: 1 to 100 characters', async () => {
    expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name: '' }))).toEqual(['name']);
    expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name: 'x'.repeat(101) }))).toEqual(['name']);
    await expect(accept('body', CreateIngredientDto, { ...validCreate, name: 'x'.repeat(100) })).resolves.toBeDefined();
    expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name: 42 }))).toEqual(['name']);
  });

  describe('name length counted as in the contract (code points)', () => {
    const clef = '\u{1D11E}'; // supplementary character: one code point, two UTF-16 units
    const heart = '\u2764\uFE0F'; // character + variation selector: two code points

    it('accepts 100 and rejects 101 supplementary characters', async () => {
      await expect(accept('body', CreateIngredientDto, { ...validCreate, name: clef.repeat(100) })).resolves.toBeDefined();
      expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name: clef.repeat(101) }))).toEqual(['name']);
    });

    it('accepts a single supplementary character as the minimum length', async () => {
      await expect(accept('body', CreateIngredientDto, { ...validCreate, name: clef })).resolves.toBeDefined();
    });

    it('counts a variation selector as its own character', async () => {
      // 50 × (U+2764 U+FE0F) is 100 code points: allowed.
      await expect(accept('body', CreateIngredientDto, { ...validCreate, name: heart.repeat(50) })).resolves.toBeDefined();
      // 99 + 2 = 101 code points: too long, although validator.js isLength would count 100.
      expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name: 'x'.repeat(99) + heart }))).toEqual([
        'name',
      ]);
    });
  });

  describe('name trimming (#135): JS trim() before validation, case kept as sent', () => {
    it('trims surrounding whitespace and keeps the case', async () => {
      await expect(
        accept('body', CreateIngredientDto, { ...validCreate, name: `  Bulgur ${TAB}${NEWLINE}` }),
      ).resolves.toMatchObject({ name: 'Bulgur' });
      await expect(accept('body', CreateIngredientDto, { ...validCreate, name: ' bulgur ' })).resolves.toMatchObject({
        name: 'bulgur',
      });
    });

    it('applies the 1–100 length to the trimmed name', async () => {
      await expect(
        accept('body', CreateIngredientDto, { ...validCreate, name: `  ${'x'.repeat(100)}  ` }),
      ).resolves.toMatchObject({ name: 'x'.repeat(100) });
      expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name: ` ${'x'.repeat(101)} ` }))).toEqual([
        'name',
      ]);
      await expect(
        accept('body', CreateIngredientDto, { ...validCreate, name: ` ${'\u{1D11E}'.repeat(100)} ` }),
      ).resolves.toMatchObject({ name: '\u{1D11E}'.repeat(100) });
    });

    it.each([
      ['spaces', '   '],
      ['a tab and a newline', `${TAB}${NEWLINE}`],
      ['a no-break space', NO_BREAK_SPACE],
    ])('rejects a name of only %s with 422 VALIDATION_FAILED on name', async (_label, name) => {
      const problem = await reject('body', CreateIngredientDto, { ...validCreate, name });
      expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
      expect(fields(problem)).toEqual(['name']);
    });

    it('leaves a non-string name unchanged, so it is still rejected', async () => {
      for (const name of [42, null, ['  Bulgur  ']]) {
        expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, name }))).toEqual(['name']);
      }
    });
  });

  it.each([
    ['inside the name', `Bul${NUL}gur`],
    ['as the whole name', NUL],
    ['next to padding that is trimmed', `  Bulgur${NUL}  `],
  ])('rejects a NUL character %s with 422 VALIDATION_FAILED on name', async (_label, name) => {
    const problem = await reject('body', CreateIngredientDto, { ...validCreate, name });
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['name']);
  });

  it('accepts only the exact units g, ml and piece', async () => {
    for (const unit of ['g', 'ml', 'piece']) {
      await expect(accept('body', CreateIngredientDto, { ...validCreate, unit })).resolves.toMatchObject({ unit });
    }
    for (const unit of ['kg', 'G', ' g', '', null]) {
      expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, unit }))).toEqual(['unit']);
    }
  });

  it('accepts a threshold of 0 or more, including decimals', async () => {
    await expect(accept('body', CreateIngredientDto, { ...validCreate, lowStockThreshold: 0 })).resolves.toBeDefined();
    await expect(accept('body', CreateIngredientDto, { ...validCreate, lowStockThreshold: 2.5 })).resolves.toBeDefined();
    expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, lowStockThreshold: -1 }))).toEqual([
      'lowStockThreshold',
    ]);
  });

  it('does not coerce a numeric string or null into a threshold', async () => {
    for (const lowStockThreshold of ['5', '', null]) {
      expect(fields(await reject('body', CreateIngredientDto, { ...validCreate, lowStockThreshold }))).toEqual([
        'lowStockThreshold',
      ]);
    }
  });
});

describe('UpdateIngredientDto (body of PUT /ingredients/{ingredientId})', () => {
  it('requires active in addition to the create fields', async () => {
    const problem = await reject('body', UpdateIngredientDto, validCreate);
    expect(problem.status).toBe(422);
    expect(fields(problem)).toEqual(['active']);
    await expect(accept('body', UpdateIngredientDto, { ...validCreate, active: false })).resolves.toEqual({
      ...validCreate,
      active: false,
    });
  });

  it('returns 422 VALIDATION_FAILED naming an undeclared field (additionalProperties: false)', async () => {
    const problem = await reject('body', UpdateIngredientDto, { ...validCreate, active: true, onHand: 50 });
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['onHand']);
  });

  it('inherits the name trim: a padded name comes back trimmed and a spaces-only name fails', async () => {
    await expect(
      accept('body', UpdateIngredientDto, { ...validCreate, name: `  Bulgur${TAB}`, active: true }),
    ).resolves.toEqual({ ...validCreate, name: 'Bulgur', active: true });
    const problem = await reject('body', UpdateIngredientDto, { ...validCreate, name: '    ', active: true });
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['name']);
  });

  it('inherits the NUL check: a NUL in the name is 422 VALIDATION_FAILED on name', async () => {
    const problem = await reject('body', UpdateIngredientDto, { ...validCreate, name: `Bul${NUL}gur`, active: true });
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['name']);
  });

  it('keeps the create rules and accepts only a real boolean for active', async () => {
    expect(fields(await reject('body', UpdateIngredientDto, { ...validCreate, name: '', active: true }))).toEqual(['name']);
    for (const active of ['true', 1, null]) {
      expect(fields(await reject('body', UpdateIngredientDto, { ...validCreate, active }))).toEqual(['active']);
    }
  });
});

describe('ListIngredientsQueryDto (query of GET /ingredients)', () => {
  it('uses the contract defaults page 1 and size 20 when the parameters are absent', async () => {
    const dto = await accept('query', ListIngredientsQueryDto, {});
    expect(dto).toBeInstanceOf(ListIngredientsQueryDto);
    expect(dto).toEqual({ page: 1, size: 20 });
  });

  it('converts valid values and strips unknown parameters', async () => {
    await expect(
      accept('query', ListIngredientsQueryDto, { page: '3', size: '100', search: 'ric', active: 'true', sort: 'name' }),
    ).resolves.toEqual({ page: 3, size: 100, search: 'ric', active: true });
    await expect(accept('query', ListIngredientsQueryDto, { active: 'false' })).resolves.toMatchObject({ active: false });
  });

  it.each(['', '0', '-1', '1.5', '1e2', ' 2', 'abc'])('rejects page=%j with 400 instead of coercing it', async (page) => {
    const problem = await reject('query', ListIngredientsQueryDto, { page });
    expect(problem).toMatchObject({ status: 400, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['page']);
  });

  it('accepts an ordinary page such as page=2', async () => {
    await expect(accept('query', ListIngredientsQueryDto, { page: '2' })).resolves.toEqual({ page: 2, size: 20 });
  });

  it('accepts the largest safe integer exactly', async () => {
    await expect(accept('query', ListIngredientsQueryDto, { page: '9007199254740991' })).resolves.toMatchObject({
      page: Number.MAX_SAFE_INTEGER,
    });
  });

  it.each(['9007199254740992', '9007199254740993', '100000000000000000000'])(
    'rejects the unsafe integer page=%s with 400 instead of rounding it',
    async (page) => {
      const problem = await reject('query', ListIngredientsQueryDto, { page });
      expect(problem).toMatchObject({ status: 400, code: ErrorCode.VALIDATION_FAILED });
      expect(fields(problem)).toEqual(['page']);
    },
  );

  it('rejects a repeated page parameter', async () => {
    expect(fields(await reject('query', ListIngredientsQueryDto, { page: ['1', '2'] }))).toEqual(['page']);
  });

  it.each(['', '0', '101', '20.0'])('rejects size=%j with 400', async (size) => {
    const problem = await reject('query', ListIngredientsQueryDto, { size });
    expect(problem.status).toBe(400);
    expect(fields(problem)).toEqual(['size']);
  });

  it('allows a search of up to 100 characters', async () => {
    await expect(accept('query', ListIngredientsQueryDto, { search: 'x'.repeat(100) })).resolves.toBeDefined();
    expect(fields(await reject('query', ListIngredientsQueryDto, { search: 'x'.repeat(101) }))).toEqual(['search']);
  });

  it('counts search characters as code points, like the name', async () => {
    await expect(accept('query', ListIngredientsQueryDto, { search: '\u{1D11E}'.repeat(100) })).resolves.toBeDefined();
    await expect(accept('query', ListIngredientsQueryDto, { search: '\u2764\uFE0F'.repeat(50) })).resolves.toBeDefined();
    const problem = await reject('query', ListIngredientsQueryDto, { search: 'x'.repeat(99) + '\u2764\uFE0F' });
    expect(problem.status).toBe(400);
    expect(fields(problem)).toEqual(['search']);
  });

  it.each([`ric${NUL}`, NUL])('rejects a search with a NUL character (%j) with 400 VALIDATION_FAILED', async (search) => {
    const problem = await reject('query', ListIngredientsQueryDto, { search });
    expect(problem).toMatchObject({ status: 400, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['search']);
  });

  it('still allows an empty search (the contract has no minimum)', async () => {
    await expect(accept('query', ListIngredientsQueryDto, { search: '' })).resolves.toMatchObject({ search: '' });
  });

  it.each(['maybe', '', '1', 'TRUE'])('rejects active=%j with 400', async (active) => {
    const problem = await reject('query', ListIngredientsQueryDto, { active });
    expect(problem.status).toBe(400);
    expect(fields(problem)).toEqual(['active']);
  });
});

describe('IngredientIdParamsDto (path of /ingredients/{ingredientId})', () => {
  it.each([
    ['a v4 UUID', '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01'],
    ['a v1 UUID', 'c232ab00-9414-11ec-b3c8-9f6bdeced846'],
    ['a v7 UUID', '0190e0b6-0b6a-7cc0-9e6e-3c7d0c1a2b3c'],
  ])('accepts %s (the contract has no version restriction)', async (_name, ingredientId) => {
    await expect(accept('param', IngredientIdParamsDto, { ingredientId })).resolves.toEqual({ ingredientId });
  });

  it.each(['abc', '', '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a0'])('rejects ingredientId=%j with 400', async (ingredientId) => {
    const problem = await reject('param', IngredientIdParamsDto, { ingredientId });
    expect(problem).toMatchObject({ status: 400, code: ErrorCode.VALIDATION_FAILED });
    expect(fields(problem)).toEqual(['ingredientId']);
  });
});
