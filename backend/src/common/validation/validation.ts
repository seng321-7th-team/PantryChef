import { HttpStatus, ValidationPipe, type ValidationError } from '@nestjs/common';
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
 * Global DTO validation. Unknown properties are stripped (`whitelist`) and a
 * failed DTO returns `422 VALIDATION_FAILED` with field errors, as the
 * contract's `UnprocessableContent` responses describe.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    transform: true,
    exceptionFactory: validationProblem,
  });
}
