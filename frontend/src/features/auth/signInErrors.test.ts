import { describe, expect, it } from 'vitest';
import { InvalidCredentialsError } from '../../api/authService';
import { ApiProblemError, NetworkError, RequestAbortedError, UnexpectedResponseError } from '../../api/errors';
import type { Problem } from '../../api/types';
import { describeSignInFailure, INVALID_CREDENTIALS_DETAIL, SIGN_IN_FAILED } from './signInErrors';

function problem(status: number, extra: Partial<Problem> = {}): Problem {
  return { type: 'about:blank', title: `Title ${status}`, status, code: `CODE_${status}`, ...extra };
}

describe('describeSignInFailure', () => {
  it('uses the scr-01b text and the server code for invalid credentials', () => {
    const error = new InvalidCredentialsError(new ApiProblemError(401, problem(401, { code: 'INVALID_CREDENTIALS' })));
    expect(describeSignInFailure(error)).toEqual({ title: SIGN_IN_FAILED, detail: INVALID_CREDENTIALS_DETAIL, code: 'INVALID_CREDENTIALS' });
  });

  it('does not invent a code when a 401 has none', () => {
    const error = new InvalidCredentialsError(new ApiProblemError(401));
    expect(describeSignInFailure(error)).toEqual({ title: SIGN_IN_FAILED, detail: INVALID_CREDENTIALS_DETAIL, code: undefined });
  });

  it('reports a missing answer as a connection problem, not as wrong credentials', () => {
    const notice = describeSignInFailure(new NetworkError());
    expect(notice?.title).toBe("Couldn't reach the server");
    expect(notice?.detail).not.toContain('password');
    expect(notice?.code).toBeUndefined();
  });

  it.each([
    ['a 5xx Problem', new ApiProblemError(503, problem(503, { code: 'INTERNAL_ERROR' })), 'INTERNAL_ERROR'],
    ['an unreadable 2xx answer', new UnexpectedResponseError(200, 'Response body is not valid JSON'), undefined],
  ])('reports %s as the service being unavailable', (_name, error, code) => {
    expect(describeSignInFailure(error)).toEqual({
      title: 'Sign-in is not available right now',
      detail: "The server couldn't sign you in. Try again later.",
      code,
    });
  });

  it("uses the server's detail, then its title, for other rejections such as 400 or 422", () => {
    expect(describeSignInFailure(new ApiProblemError(422, problem(422, { detail: 'username is too short' })))).toEqual({
      title: SIGN_IN_FAILED,
      detail: 'username is too short',
      code: 'CODE_422',
    });
    expect(describeSignInFailure(new ApiProblemError(400, problem(400)))?.detail).toBe('Title 400');
    expect(describeSignInFailure(new ApiProblemError(400))).toEqual({
      title: SIGN_IN_FAILED,
      detail: 'The server rejected the request (status 400).',
      code: undefined,
    });
  });

  it.each([400, 422])('lists the errors[] field messages of a %s answer', (status) => {
    const error = new ApiProblemError(
      status,
      problem(status, {
        code: 'VALIDATION_FAILED',
        detail: 'One or more fields are invalid.',
        errors: [
          { field: 'username', message: 'username must be longer than or equal to 3 characters' },
          { field: 'password', message: 'password should not be empty' },
        ],
      }),
    );
    expect(describeSignInFailure(error)).toEqual({
      title: SIGN_IN_FAILED,
      detail: 'One or more fields are invalid.',
      code: 'VALIDATION_FAILED',
      fields: ['username: username must be longer than or equal to 3 characters', 'password: password should not be empty'],
    });
  });

  it('keeps the detail as the fallback when errors[] is missing or empty', () => {
    const empty = new ApiProblemError(422, problem(422, { detail: 'One or more fields are invalid.', errors: [] }));
    expect(describeSignInFailure(empty)).toEqual({ title: SIGN_IN_FAILED, detail: 'One or more fields are invalid.', code: 'CODE_422' });
    expect(describeSignInFailure(new ApiProblemError(422, problem(422)))).not.toHaveProperty('fields');
  });

  it('does not list errors[] for statuses other than 400 and 422', () => {
    const error = new ApiProblemError(403, problem(403, { errors: [{ field: 'role', message: 'not allowed' }] }));
    expect(describeSignInFailure(error)).not.toHaveProperty('fields');
  });

  it('shows nothing for a cancelled request', () => {
    expect(describeSignInFailure(new RequestAbortedError())).toBeNull();
  });

  it('has a generic message for anything else', () => {
    expect(describeSignInFailure(new Error('boom'))).toEqual({ title: SIGN_IN_FAILED, detail: 'Something went wrong. Try again.' });
  });
});
