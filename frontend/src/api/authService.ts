import { ApiProblemError } from './errors';
import type { RequestOptions } from './ordersService';
import type { LoginRequest, TokenResponse, User } from './types';

/**
 * `POST /auth/login` answered 401: wrong username or password, or an inactive account. It is a
 * form error on the sign-in screen, not an expired session. The original status, code and Problem
 * stay available, and it is still an `ApiProblemError`.
 */
export class InvalidCredentialsError extends ApiProblemError {
  constructor(source: ApiProblemError) {
    super(source.status, source.problem);
    this.name = 'InvalidCredentialsError';
  }
}

/**
 * Sign-in and the current user. Token storage, session state and what happens when a token
 * expires are not part of this interface yet (#133).
 */
export interface AuthService {
  /** `POST /auth/login`. Sends no bearer token. A 401 answer rejects with `InvalidCredentialsError`. */
  login(credentials: LoginRequest, options?: RequestOptions): Promise<TokenResponse>;
  /**
   * `GET /auth/me` with the current access token. A 401 answer (missing, invalid or expired token)
   * rejects with a plain `ApiProblemError`, never `InvalidCredentialsError`.
   */
  getCurrentUser(options?: RequestOptions): Promise<User>;
}
