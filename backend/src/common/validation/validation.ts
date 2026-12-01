import { HttpStatus, ValidationPipe, type ArgumentMetadata, type ValidationError } from '@nestjs/common';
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
 * The contract's status split for DTO validation: only body DTOs are
 * `422 VALIDATION_FAILED` (`UnprocessableContent`); query and path DTOs are
 * `400 VALIDATION_FAILED` (`BadRequest`, wrong parameter type or format).
 * Both keep the `errors[]` field list.
 */
export class ContractValidationPipe extends ValidationPipe {
  override async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      if (metadata.type !== 'body' && error instanceof ProblemException) {
        throw new ProblemException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, 'Bad request', {
          detail: 'One or more parameters are invalid.',
          errors: error.problemOptions.errors,
        });
      }
      throw error;
    }
  }
}

/**
 * Global DTO validation. Unknown properties are stripped (`whitelist`); a
 * failed body DTO returns `422` and a failed query or path DTO returns `400`,
 * both `VALIDATION_FAILED` with field errors (see ContractValidationPipe).
 */
export function createValidationPipe(): ContractValidationPipe {
  return new ContractValidationPipe({
    whitelist: true,
    transform: true,
    exceptionFactory: validationProblem,
  });
}
