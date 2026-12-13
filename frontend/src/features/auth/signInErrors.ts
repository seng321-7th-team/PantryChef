import { InvalidCredentialsError } from '../../api/authService';
import { ApiProblemError, isAbortError, isUncertainOutcome, NetworkError } from '../../api/errors';

/** What the sign-in form shows after a failed `login` call. `code` is set only when the server sent one. */
export interface SignInNotice {
  title: string;
  detail: string;
  code?: string | undefined;
  /** `field: message` lines from the Problem `errors[]` of a 400 or 422 answer, when there are any. */
  fields?: string[];
}

/** Copy of Figma scr-01b-login-error. */
export const SIGN_IN_FAILED = 'Sign-in failed';
export const INVALID_CREDENTIALS_DETAIL = 'Wrong username or password, or the account is not active.';

/**
 * Turns a rejected `AuthService.login` call into a message for the sign-in form.
 *
 * - `InvalidCredentialsError` (401): the scr-01b text. This is the only case that talks about the
 *   username or password.
 * - No answer: a connection message.
 * - A 5xx or unreadable answer: the server could not sign the user in right now.
 * - Any other `ApiProblemError` (for example 400 or 422): the server's own text. For 400 and 422
 *   the Problem `errors[]` entries are listed too, because the `detail` of a validation answer is
 *   generic ("One or more fields are invalid.").
 * - A cancelled request (the screen closed): no message.
 */
export function describeSignInFailure(error: unknown): SignInNotice | null {
  if (isAbortError(error)) return null;

  if (error instanceof InvalidCredentialsError) {
    return { title: SIGN_IN_FAILED, detail: INVALID_CREDENTIALS_DETAIL, code: error.code };
  }

  if (error instanceof NetworkError) {
    return { title: "Couldn't reach the server", detail: 'Check your connection and try again.' };
  }

  if (isUncertainOutcome(error)) {
    return {
      title: 'Sign-in is not available right now',
      detail: "The server couldn't sign you in. Try again later.",
      code: error instanceof ApiProblemError ? error.code : undefined,
    };
  }

  if (error instanceof ApiProblemError) {
    const detail =
      error.problem?.detail ?? error.problem?.title ?? `The server rejected the request (status ${error.status}).`;
    const isValidation = error.status === 400 || error.status === 422;
    const fields = isValidation ? (error.problem?.errors ?? []).map((entry) => `${entry.field}: ${entry.message}`) : [];
    return { title: SIGN_IN_FAILED, detail, code: error.code, ...(fields.length > 0 ? { fields } : {}) };
  }

  return { title: SIGN_IN_FAILED, detail: 'Something went wrong. Try again.' };
}
