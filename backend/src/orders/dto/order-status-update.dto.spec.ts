import { ProblemException, type ProblemDetails } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { OrderStatusUpdateDto } from './order-status-update.dto';

function validate(body: unknown): Promise<unknown> {
  return createValidationPipe().transform(body, { type: 'body', metatype: OrderStatusUpdateDto });
}

/** The 422 problem of an invalid body, or undefined for a valid one. */
async function problemOf(body: unknown): Promise<ProblemDetails | undefined> {
  try {
    await validate(body);
    return undefined;
  } catch (error) {
    if (!(error instanceof ProblemException)) {
      throw error;
    }
    return error.toProblem();
  }
}

/** The fields that failed validation, each once, after checking the 422 problem. */
async function failedFields(body: unknown): Promise<string[]> {
  const problem = await problemOf(body);
  if (problem === undefined) {
    return [];
  }
  expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
  return [...new Set(problem.errors?.map((error) => error.field))];
}

describe('OrderStatusUpdateDto (OrderStatusUpdate, contract 0.4.0)', () => {
  it.each([
    [{ status: 'PREPARING' }],
    [{ status: 'READY' }],
    [{ status: 'CANCELLED' }],
    [{ status: 'CANCELLED', reason: 'Customer left before the dish was served.' }],
  ])('accepts the contract example %j', async (body) => {
    const dto = await validate(body);

    expect(dto).toBeInstanceOf(OrderStatusUpdateDto);
    expect(dto).toEqual(body);
  });

  it.each(['PENDING', 'DELIVERED', 'preparing', '', 1, null])('rejects status %j', async (status) => {
    await expect(failedFields({ status })).resolves.toEqual(['status']);
  });

  it('requires status', async () => {
    await expect(failedFields({ reason: 'No status' })).resolves.toEqual(['status']);
  });

  describe('reason: 3–500 characters counted as code points, optional', () => {
    it('accepts 3 and 500 characters, and a reason on any target', async () => {
      await expect(failedFields({ status: 'CANCELLED', reason: 'abc' })).resolves.toEqual([]);
      await expect(failedFields({ status: 'CANCELLED', reason: 'r'.repeat(500) })).resolves.toEqual([]);
      await expect(failedFields({ status: 'PREPARING', reason: 'Rush order' })).resolves.toEqual([]);
    });

    it('rejects 2 and 501 characters', async () => {
      const short = await problemOf({ status: 'CANCELLED', reason: 'ab' });
      const long = await problemOf({ status: 'CANCELLED', reason: 'r'.repeat(501) });

      expect(short?.errors).toEqual([{ field: 'reason', message: 'reason must be at least 3 characters' }]);
      expect(long?.errors).toEqual([{ field: 'reason', message: 'reason must be at most 500 characters' }]);
    });

    it('counts a character outside the BMP as one, like char_length (3 emoji pass, 2 fail)', async () => {
      await expect(failedFields({ status: 'CANCELLED', reason: '\u{1F355}\u{1F355}\u{1F355}' })).resolves.toEqual([]);
      await expect(failedFields({ status: 'CANCELLED', reason: '\u{1F355}\u{1F355}' })).resolves.toEqual(['reason']);
      await expect(failedFields({ status: 'CANCELLED', reason: '\u{1F355}'.repeat(500) })).resolves.toEqual([]);
      await expect(failedFields({ status: 'CANCELLED', reason: '\u{1F355}'.repeat(501) })).resolves.toEqual(['reason']);
    });

    it('keeps surrounding whitespace: the contract does not trim the reason', async () => {
      await expect(validate({ status: 'CANCELLED', reason: '  ok  ' })).resolves.toEqual({ status: 'CANCELLED', reason: '  ok  ' });
    });

    it.each([
      ['a NUL character', 'no\u0000reason'],
      ['null', null],
      ['a number', 123],
    ])('rejects %s with 422 VALIDATION_FAILED', async (_case, reason) => {
      await expect(failedFields({ status: 'CANCELLED', reason })).resolves.toEqual(['reason']);
    });
  });

  it('rejects unknown fields (additionalProperties: false)', async () => {
    await expect(failedFields({ status: 'READY', note: 'extra' })).resolves.toEqual(['note']);
  });

  it('reports every invalid field at once', async () => {
    expect((await failedFields({ status: 'PENDING', reason: 'x', extra: true })).sort()).toEqual(['extra', 'reason', 'status']);
  });
});
