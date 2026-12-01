import type { ValidationError } from '@nestjs/common';
import { ErrorCode } from '../problem/error-code';
import { toFieldErrors, validationProblem } from './validation';

function error(property: string, constraints?: Record<string, string>, children: ValidationError[] = []): ValidationError {
  return { property, constraints, children };
}

describe('toFieldErrors', () => {
  it('returns one entry per failed constraint', () => {
    expect(
      toFieldErrors([error('tableLabel', { maxLength: 'too long', isString: 'not a string' })]),
    ).toEqual([
      { field: 'tableLabel', message: 'too long' },
      { field: 'tableLabel', message: 'not a string' },
    ]);
  });

  it('builds JSON paths for nested objects and array items', () => {
    const nested = error('items', undefined, [
      error('0', undefined, [error('quantity', { max: 'quantity must not be greater than 50' })]),
    ]);
    const deep = error('cancellation', undefined, [error('reason', { minLength: 'too short' })]);

    expect(toFieldErrors([nested, deep])).toEqual([
      { field: 'items[0].quantity', message: 'quantity must not be greater than 50' },
      { field: 'cancellation.reason', message: 'too short' },
    ]);
  });
});

describe('validationProblem', () => {
  it('is a 422 VALIDATION_FAILED problem with field errors', () => {
    const problem = validationProblem([error('note', { isString: 'note must be a string' })]).toProblem();
    expect(problem).toEqual({
      type: '/problems/validation-failed',
      title: 'Validation failed',
      status: 422,
      code: ErrorCode.VALIDATION_FAILED,
      detail: 'One or more fields are invalid.',
      errors: [{ field: 'note', message: 'note must be a string' }],
    });
  });
});

// createValidationPipe() (whitelist, 422 response) is tested over HTTP in test/http-pipeline.spec.ts.
