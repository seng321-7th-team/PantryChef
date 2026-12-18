import { HttpException } from '@nestjs/common';
import { ErrorCode, problemTypeFor } from './error-code';
import { ProblemException, serviceUnavailable } from './problem-details';

describe('ErrorCode', () => {
  it('lists the codes of contract 0.5.0 in the same order', () => {
    expect(Object.values(ErrorCode)).toEqual([
      'BAD_REQUEST',
      'VALIDATION_FAILED',
      'UNAUTHENTICATED',
      'INVALID_CREDENTIALS',
      'FORBIDDEN',
      'LATE_CANCEL_NOT_PERMITTED',
      'RESOURCE_NOT_FOUND',
      'DUPLICATE_RESOURCE',
      'RESOURCE_IN_USE',
      'INSUFFICIENT_STOCK',
      'NEGATIVE_AVAILABLE_STOCK',
      'INVALID_STATUS_TRANSITION',
      'CANCELLATION_REASON_REQUIRED',
      'MENU_ITEM_UNAVAILABLE',
      'INGREDIENT_INACTIVE',
      'IDEMPOTENCY_KEY_REUSED',
      'PAYLOAD_TOO_LARGE',
      'UNSUPPORTED_MEDIA_TYPE',
      'RATE_LIMITED',
      'CLIENT_ERROR',
      'INTERNAL_ERROR',
      'SERVICE_UNAVAILABLE',
      'CANNOT_DEACTIVATE_SELF',
      'LAST_ACTIVE_MANAGER',
    ]);
  });
});

describe('problemTypeFor', () => {
  it('gives the problem types of the contract 0.5.0 examples for the staff conflicts', () => {
    expect(problemTypeFor(ErrorCode.CANNOT_DEACTIVATE_SELF)).toBe('/problems/cannot-deactivate-self');
    expect(problemTypeFor(ErrorCode.LAST_ACTIVE_MANAGER)).toBe('/problems/last-active-manager');
  });
});

describe('serviceUnavailable', () => {
  it('is 503 SERVICE_UNAVAILABLE with a 5-second Retry-After that stays out of the body', () => {
    const exception = serviceUnavailable();

    expect(exception.retryAfterSeconds).toBe(5);
    expect(exception.toProblem()).toEqual({
      type: '/problems/service-unavailable',
      title: 'Service unavailable',
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      detail: 'The database is unavailable. Nothing was committed; retry after the Retry-After delay.',
    });
  });

  it('takes its own detail and delay', () => {
    const exception = serviceUnavailable('Deadlock retries exhausted.', 2);
    expect(exception.retryAfterSeconds).toBe(2);
    expect(exception.toProblem().detail).toBe('Deadlock retries exhausted.');
  });
});

describe('problemTypeFor', () => {
  it('builds the relative type URI used in the contract examples', () => {
    expect(problemTypeFor(ErrorCode.INSUFFICIENT_STOCK)).toBe('/problems/insufficient-stock');
    expect(problemTypeFor(ErrorCode.INVALID_STATUS_TRANSITION)).toBe(
      '/problems/invalid-status-transition',
    );
  });
});

describe('ProblemException', () => {
  it('is an HttpException with the given status', () => {
    const exception = new ProblemException(409, ErrorCode.INVALID_STATUS_TRANSITION, 'Invalid status transition');
    expect(exception).toBeInstanceOf(HttpException);
    expect(exception.getStatus()).toBe(409);
  });

  it('produces Problem Details with detail, field errors and extensions', () => {
    const exception = new ProblemException(409, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock', {
      detail: 'Not enough tomato.',
      errors: [{ field: 'items[0].quantity', message: 'too high' }],
      extensions: { shortages: [{ ingredientName: 'Tomato' }] },
    });

    expect(exception.toProblem()).toEqual({
      type: '/problems/insufficient-stock',
      title: 'Insufficient stock',
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      detail: 'Not enough tomato.',
      errors: [{ field: 'items[0].quantity', message: 'too high' }],
      shortages: [{ ingredientName: 'Tomato' }],
    });
  });

  it('omits optional members that were not given', () => {
    expect(new ProblemException(403, ErrorCode.FORBIDDEN, 'Forbidden').toProblem()).toEqual({
      type: '/problems/forbidden',
      title: 'Forbidden',
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('does not let extensions override the standard members', () => {
    const problem = new ProblemException(404, ErrorCode.RESOURCE_NOT_FOUND, 'Not found', {
      extensions: { status: 200, code: 'X' },
    }).toProblem();
    expect(problem.status).toBe(404);
    expect(problem.code).toBe('RESOURCE_NOT_FOUND');
  });
});
