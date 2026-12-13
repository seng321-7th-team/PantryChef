import { InvalidCredentialsError, type AuthService } from './authService';
import { ApiProblemError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import type { RequestOptions } from './ordersService';
import type { LoginRequest, TokenResponse, User } from './types';

export type HttpAuthServiceOptions = HttpClientOptions;

export function createHttpAuthService(options: HttpAuthServiceOptions): AuthService {
  // POST /auth/login is public (`security: []`), so it never carries a bearer token, not even a stale one.
  // Its 401 means wrong credentials, so it doesn't get the session's `onUnauthorized` either.
  const publicClient = createHttpClient({
    baseUrl: options.baseUrl,
    getAccessToken: () => null,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
  const client = createHttpClient(options);

  return {
    async login(credentials: LoginRequest, requestOptions?: RequestOptions) {
      const body: LoginRequest = { username: credentials.username, password: credentials.password };
      try {
        return await publicClient.request<TokenResponse>(
          '/auth/login',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
          requestOptions?.signal,
        );
      } catch (error) {
        if (error instanceof ApiProblemError && error.status === 401) throw new InvalidCredentialsError(error);
        throw error;
      }
    },

    getCurrentUser(requestOptions?: RequestOptions) {
      return client.request<User>('/auth/me', { method: 'GET' }, requestOptions?.signal);
    },
  };
}
