import { ProblemException, type ProblemDetails } from '../common/problem/problem-details';
import { createValidationPipe } from '../common/validation/validation';
import { escapeLike } from './inventory.service';
import { StockAdjustmentInputDto } from './stock-adjustment-input.dto';

const INGREDIENT = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';

function validate(body: unknown): Promise<unknown> {
  return createValidationPipe().transform(body, { type: 'body', metatype: StockAdjustmentInputDto });
}

/** The fields that failed validation, each once. */
async function failedFields(body: unknown): Promise<string[]> {
  let problem: ProblemDetails;
  try {
    await validate(body);
    return [];
  } catch (error) {
    if (!(error instanceof ProblemException)) {
      throw error;
    }
    problem = error.toProblem();
  }
  expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
  return [...new Set(problem.errors?.map((error) => error.field))];
}

describe('StockAdjustmentInputDto', () => {
  it('accepts the contract example and a negative correction', async () => {
    const example = { ingredientId: INGREDIENT, quantityDelta: 5000, reason: 'INITIAL_STOCK', note: 'Opening stock count' };

    await expect(validate(example)).resolves.toEqual(example);
    await expect(failedFields({ ingredientId: INGREDIENT, quantityDelta: -0.5, reason: 'WASTE' })).resolves.toEqual([]);
  });

  it('rejects a zero delta and a non-number delta', async () => {
    await expect(failedFields({ ingredientId: INGREDIENT, quantityDelta: 0, reason: 'OTHER' })).resolves.toEqual([
      'quantityDelta',
    ]);
    await expect(failedFields({ ingredientId: INGREDIENT, quantityDelta: '5', reason: 'OTHER' })).resolves.toEqual([
      'quantityDelta',
    ]);
  });

  it('requires a positive delta for INITIAL_STOCK only', async () => {
    await expect(failedFields({ ingredientId: INGREDIENT, quantityDelta: -1, reason: 'INITIAL_STOCK' })).resolves.toEqual([
      'quantityDelta',
    ]);
    await expect(failedFields({ ingredientId: INGREDIENT, quantityDelta: -1, reason: 'PURCHASE_RECEIVED' })).resolves.toEqual(
      [],
    );
  });

  it('rejects an unknown reason, a bad ingredientId and a missing reason', async () => {
    await expect(failedFields({ ingredientId: 'x', quantityDelta: 1, reason: 'THEFT' })).resolves.toEqual([
      'ingredientId',
      'reason',
    ]);
    await expect(failedFields({ ingredientId: INGREDIENT, quantityDelta: 1 })).resolves.toEqual(['reason']);
  });

  it('counts the note length in code points, like varchar(500)', async () => {
    const body = (note: string) => ({ ingredientId: INGREDIENT, quantityDelta: 1, reason: 'OTHER', note });

    // U+1F600 is one code point but two UTF-16 units.
    await expect(failedFields(body('\u{1F600}'.repeat(500)))).resolves.toEqual([]);
    await expect(failedFields(body('\u{1F600}'.repeat(501)))).resolves.toEqual(['note']);
    // e + combining accent is two code points that look like one character.
    await expect(failedFields(body('é'.repeat(250)))).resolves.toEqual([]);
    await expect(failedFields(body('é'.repeat(251)))).resolves.toEqual(['note']);
    await expect(failedFields(body(42 as unknown as string))).resolves.toEqual(['note']);
  });
});

describe('escapeLike', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
    expect(escapeLike('Tomato')).toBe('Tomato');
  });
});
