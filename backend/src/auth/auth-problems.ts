import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';

/** One detail for every token failure, so a response never tells which check failed. */
export const UNAUTHENTICATED_DETAIL = 'The access token is missing, invalid or expired.';

/** One detail for every sign-in failure (wrong password, unknown user, inactive account). */
export const INVALID_CREDENTIALS_DETAIL = 'Invalid username or password, or the account is inactive.';

export function unauthenticated(): ProblemException {
  return new ProblemException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, 'Unauthenticated', {
    detail: UNAUTHENTICATED_DETAIL,
  });
}

export function invalidCredentials(): ProblemException {
  return new ProblemException(HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_CREDENTIALS, 'Invalid credentials', {
    detail: INVALID_CREDENTIALS_DETAIL,
  });
}

export function forbidden(): ProblemException {
  return new ProblemException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Forbidden', {
    detail: "The user's role or permissions do not allow this operation.",
  });
}
