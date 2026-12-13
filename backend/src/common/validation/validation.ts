import {
  HttpStatus,
  ValidationPipe,
  type ArgumentMetadata,
  type PipeTransform,
  type ValidationError,
  type ValidationPipeOptions,
} from '@nestjs/common';
import { ErrorCode } from '../problem/error-code';
import { FieldError, ProblemException } from '../problem/problem-details';

/** Flattens class-validator errors into `FieldError` entries with a JSON path (`items[0].quantity`). */
export function toFieldErrors(errors: ValidationError[], parentPath = ''): FieldError[] {
  return errors.flatMap((error) => {
    const isIndex = /^\d+$/.test(error.property);
    let path: string;
    if (isIndex) {
      path = `${parentPath}[${error.property}]`;
    } else {
      path = parentPath === '' ? error.property : `${parentPath}.${error.property}`;
    }
    const own = Object.values(error.constraints ?? {}).map((message) => ({ field: path, message }));
    return [...own, ...toFieldErrors(error.children ?? [], path)];
  });
}

export function validationProblem(errors: ValidationError[]): ProblemException {
  return new ProblemException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.VALIDATION_FAILED,
    'Validation failed',
    { detail: 'One or more fields are invalid.', errors: toFieldErrors(errors) },
  );
}

/**
 * DTO validation with the contract's rules (api/openapi.yaml 0.3.0, "Errors"):
 *
 * - Body DTOs accept only the documented fields: an undeclared field fails like any
 *   other invalid field (`forbidNonWhitelisted`), and every body failure is
 *   `422 VALIDATION_FAILED` (`UnprocessableContent`).
 * - Query and path DTOs drop undeclared parameters silently (`whitelist` only); a
 *   declared parameter with a wrong type or format is `400 VALIDATION_FAILED`
 *   (`BadRequest`).
 *
 * Both keep the `errors[]` field list. Each kind has its own ValidationPipe, so the
 * choice never depends on shared mutable state between concurrent requests.
 */
export class ContractValidationPipe implements PipeTransform<unknown, Promise<unknown>> {
  private readonly bodyPipe: ValidationPipe;
  private readonly parameterPipe: ValidationPipe;

  constructor(options: ValidationPipeOptions = {}) {
    this.bodyPipe = new ValidationPipe({ ...options, whitelist: true, forbidNonWhitelisted: true });
    this.parameterPipe = new ValidationPipe({
      ...options,
      whitelist: true,
      forbidNonWhitelisted: false,
    });
  }

  async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    if (metadata.type === 'body') {
      return (await this.bodyPipe.transform(value, metadata)) as unknown;
    }
    try {
      return (await this.parameterPipe.transform(value, metadata)) as unknown;
    } catch (error) {
      if (error instanceof ProblemException) {
        throw new ProblemException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, 'Bad request', {
          detail: 'One or more parameters are invalid.',
          errors: error.problemOptions.errors,
        });
      }
      throw error;
    }
  }
}

/** Global DTO validation; see ContractValidationPipe for the body and parameter rules. */
export function createValidationPipe(): ContractValidationPipe {
  return new ContractValidationPipe({
    transform: true,
    exceptionFactory: validationProblem,
  });
}
