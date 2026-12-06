import type { ArgumentMetadata, ValidationError } from '@nestjs/common';
import { IsInt } from 'class-validator';
import { ErrorCode } from '../problem/error-code';
import { ProblemException } from '../problem/problem-details';
import { ContractValidationPipe, createValidationPipe, toFieldErrors, validationProblem } from './validation';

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

class CountDto {
  @IsInt()
  count!: number;
}

async function problemFor(type: ArgumentMetadata['type']): Promise<ProblemException> {
  const pipe = createValidationPipe();
  const error: unknown = await pipe.transform({ count: 'x' }, { type, metatype: CountDto }).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ProblemException);
  return error as ProblemException;
}

describe('ContractValidationPipe', () => {
  it('is what createValidationPipe() returns', () => {
    expect(createValidationPipe()).toBeInstanceOf(ContractValidationPipe);
  });

  it('keeps 422 for a body DTO', async () => {
    const problem = (await problemFor('body')).toProblem();
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED, title: 'Validation failed' });
    expect(problem.errors).toEqual([{ field: 'count', message: expect.any(String) }]);
  });

  it.each(['query', 'param'] as const)('turns a %s DTO failure into 400 with the same field errors', async (type) => {
    const problem = (await problemFor(type)).toProblem();
    expect(problem).toEqual({
      type: '/problems/validation-failed',
      title: 'Bad request',
      status: 400,
      code: ErrorCode.VALIDATION_FAILED,
      detail: 'One or more parameters are invalid.',
      errors: [{ field: 'count', message: expect.any(String) }],
    });
  });

  it('passes valid values through', async () => {
    await expect(createValidationPipe().transform({ count: 3 }, { type: 'query', metatype: CountDto })).resolves.toEqual({
      count: 3,
    });
  });

  it('rejects an undeclared body field with 422 and names the field', async () => {
    const error: unknown = await createValidationPipe()
      .transform({ count: 3, role: 'MANAGER' }, { type: 'body', metatype: CountDto })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProblemException);
    const problem = (error as ProblemException).toProblem();
    expect(problem).toMatchObject({ status: 422, code: ErrorCode.VALIDATION_FAILED });
    expect(problem.errors).toEqual([{ field: 'role', message: expect.stringContaining('should not exist') }]);
  });

  it.each(['query', 'param'] as const)('drops an undeclared %s property without an error', async (type) => {
    const result = await createValidationPipe().transform({ count: 3, sort: 'name' }, { type, metatype: CountDto });
    expect(result).toBeInstanceOf(CountDto);
    expect(result).toEqual({ count: 3 });
  });

  it('runs concurrent body and query validations with their own rules', async () => {
    const pipe = createValidationPipe();
    const [body, query] = await Promise.allSettled([
      pipe.transform({ count: 1, extra: true }, { type: 'body', metatype: CountDto }),
      pipe.transform({ count: 1, extra: true }, { type: 'query', metatype: CountDto }),
    ]);
    expect(body.status).toBe('rejected');
    expect(query).toEqual({ status: 'fulfilled', value: { count: 1 } });
  });
});

// Whitelisting and the HTTP status codes are also tested end to end in test/http-pipeline.spec.ts.
