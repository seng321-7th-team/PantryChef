import { Type } from 'class-transformer';
import { IsDefined, ValidateNested } from 'class-validator';
import { ProblemException, type ProblemDetails } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { RecipeInputDto, repeatedIngredientLines } from './recipe-input.dto';

const A = '3f2b8c1e-6a4d-4e7f-9b2c-1d0e5f6a7b8c';
const B = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';

/**
 * Like `POST /menu-items`, which nests RecipeInput under `recipe` (S3-37A). ValidateNested
 * alone skips a missing `recipe`, so the required field also needs IsDefined.
 */
class WithNestedRecipe {
  @IsDefined()
  @ValidateNested()
  @Type(() => RecipeInputDto)
  recipe!: RecipeInputDto;
}

async function validate(body: unknown, metatype: new () => object = RecipeInputDto): Promise<unknown> {
  return createValidationPipe().transform(body, { type: 'body', metatype });
}

async function problemOf(body: unknown, metatype?: new () => object): Promise<ProblemDetails> {
  try {
    await validate(body, metatype);
  } catch (error) {
    if (error instanceof ProblemException) {
      return error.toProblem();
    }
    throw error;
  }
  throw new Error('expected a validation problem');
}

describe('RecipeInputDto', () => {
  it('accepts lines with different ingredients and positive quantities', async () => {
    const body = {
      lines: [
        { ingredientId: A, quantity: 0.25 },
        { ingredientId: B, quantity: 3 },
      ],
    };

    await expect(validate(body)).resolves.toEqual(body);
  });

  it('rejects an empty lines array with 422 on the field lines', async () => {
    const problem = await problemOf({ lines: [] });

    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
    expect(problem.errors?.map((error) => error.field)).toEqual(['lines']);
  });

  it('rejects a repeated ingredientId, also in another letter case', async () => {
    const problem = await problemOf({
      lines: [
        { ingredientId: A, quantity: 1 },
        { ingredientId: B, quantity: 1 },
        { ingredientId: A.toUpperCase(), quantity: 2 },
      ],
    });

    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
    expect(problem.errors).toEqual([
      { field: 'lines', message: 'each ingredientId may appear only once (lines[2] repeats lines[0])' },
    ]);
  });

  it('names the line of a bad ingredientId or quantity', async () => {
    const problem = await problemOf({
      lines: [
        { ingredientId: 'not-a-uuid', quantity: 1 },
        { ingredientId: B, quantity: 0 },
        { ingredientId: A, quantity: '2' },
      ],
    });

    expect(problem.status).toBe(422);
    expect([...new Set(problem.errors?.map((error) => error.field))]).toEqual([
      'lines[0].ingredientId',
      'lines[1].quantity',
      'lines[2].quantity',
    ]);
  });

  it('prefixes the fields with recipe when it is nested, as in POST /menu-items', async () => {
    const problem = await problemOf({ recipe: { lines: [] } }, WithNestedRecipe);

    expect(problem.errors?.map((error) => error.field)).toEqual(['recipe.lines']);
  });

  it('rejects a missing or null nested recipe with 422 on the field recipe', async () => {
    for (const body of [{}, { recipe: null }]) {
      const problem = await problemOf(body, WithNestedRecipe);

      expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
      expect([...new Set(problem.errors?.map((error) => error.field))]).toEqual(['recipe']);
      expect(problem.errors).toContainEqual({ field: 'recipe', message: 'recipe should not be null or undefined' });
    }
  });
});

describe('repeatedIngredientLines', () => {
  it('returns each repeat with the index of the first line, and skips lines without an id', () => {
    expect(
      repeatedIngredientLines([{ ingredientId: A }, null, { ingredientId: A }, { quantity: 1 }, { ingredientId: A }]),
    ).toEqual([
      [2, 0],
      [4, 0],
    ]);
  });
});
