import type { HttpClientOptions } from '../api/httpClient';
import { SessionExpiredError, type Session } from './session';

export type ProtectedHttpOptions = Required<Pick<HttpClientOptions, 'getAccessToken' | 'getRequestContext' | 'onUnauthorized'>>;

/**
 * The options of a protected HTTP client (every request except `POST /auth/login`): the session's
 * token, request identity and 401 handler, except that a request is never sent without a token.
 *
 * `session.getAccessToken()` returns `null` when there is no token, for example after sign-out,
 * or right after another request of the same group found the token expired and ended the session.
 * Such a request would leave without `Authorization`, so it is rejected with `SessionExpiredError`
 * before anything is sent. The login client has its own options and is not affected.
 */
export function protectedHttpOptions(session: Session): ProtectedHttpOptions {
  return {
    ...session.httpOptions,
    getAccessToken: () => {
      const token = session.getAccessToken();
      if (token === null) throw new SessionExpiredError();
      return token;
    },
  };
}
