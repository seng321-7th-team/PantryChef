import type { ExecutionContext } from '@nestjs/common';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { orderStatusParamsFromContext, parseOrderStatusParams } from './order-status-params.decorator';

const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
const KEY_MESSAGE = 'Idempotency-Key must be between 8 and 64 characters long';

function problemOf(call: () => unknown): ProblemException {
  try {
    call();
  } catch (error) {
    if (error instanceof ProblemException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a ProblemException');
}

describe('parseOrderStatusParams', () => {
  it('returns the order id without a key when the header is not sent', () => {
    expect(parseOrderStatusParams(ORDER_ID, undefined)).toEqual({ orderId: ORDER_ID });
  });

  it.each(['status-key-0001', 'k'.repeat(8), 'k'.repeat(64)])('returns a valid key %s unchanged', (key) => {
    expect(parseOrderStatusParams(ORDER_ID, key)).toEqual({ orderId: ORDER_ID, idempotencyKey: key });
  });

  it('accepts an upper-case UUID as GET /orders/{orderId} does', () => {
    expect(parseOrderStatusParams(ORDER_ID.toUpperCase(), undefined)).toEqual({ orderId: ORDER_ID.toUpperCase() });
  });

  it('joins repeated headers with ", " as Node.js does', () => {
    expect(parseOrderStatusParams(ORDER_ID, ['first-key', 'second-key'])).toEqual({
      orderId: ORDER_ID,
      idempotencyKey: 'first-key, second-key',
    });
  });

  it.each(['42', 'not-a-uuid', `${ORDER_ID}0`])('rejects orderId %s with 400 VALIDATION_FAILED', (orderId) => {
    const problem = problemOf(() => parseOrderStatusParams(orderId, undefined));

    expect(problem.toProblem()).toEqual({
      type: '/problems/validation-failed',
      title: 'Bad request',
      status: 400,
      code: ErrorCode.VALIDATION_FAILED,
      detail: 'One or more parameters are invalid.',
      errors: [{ field: 'orderId', message: 'orderId must be a UUID' }],
    });
  });

  it.each([
    ['empty (sent without a value)', ''],
    ['7 characters', 'k'.repeat(7)],
    ['65 characters', 'k'.repeat(65)],
  ])('rejects a key that is %s with 400 VALIDATION_FAILED naming the header', (_case, key) => {
    const problem = problemOf(() => parseOrderStatusParams(ORDER_ID, key));

    expect(problem.toProblem()).toMatchObject({
      status: 400,
      code: ErrorCode.VALIDATION_FAILED,
      errors: [{ field: 'Idempotency-Key', message: KEY_MESSAGE }],
    });
  });

  it('names both parameters when both are invalid, the path parameter first', () => {
    const problem = problemOf(() => parseOrderStatusParams('42', 'short'));

    expect(problem.toProblem().errors).toEqual([
      { field: 'orderId', message: 'orderId must be a UUID' },
      { field: 'Idempotency-Key', message: KEY_MESSAGE },
    ]);
  });
});

describe('orderStatusParamsFromContext', () => {
  it('reads the path parameter and the header of the current request', () => {
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ params: { orderId: ORDER_ID }, headers: { 'idempotency-key': 'status-key-0001' } }) }),
    } as unknown as ExecutionContext;

    expect(orderStatusParamsFromContext(undefined, context)).toEqual({ orderId: ORDER_ID, idempotencyKey: 'status-key-0001' });
  });
});
