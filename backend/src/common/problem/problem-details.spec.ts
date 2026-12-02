import { HttpException } from '@nestjs/common';
import { ErrorCode, problemTypeFor } from './error-code';
import { ProblemException } from './problem-details';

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
