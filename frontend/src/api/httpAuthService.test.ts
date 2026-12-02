import { describe, expect, it, vi } from 'vitest';
import { InvalidCredentialsError } from './authService';
import { ApiProblemError } from './errors';
import { createHttpAuthService } from './httpAuthService';
import type { TokenResponse, User } from './types';

// Controlled fetch responses only: these tests check the adapter against the contract shapes,
// not a running backend.

const user: User = {
  id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
  username: 'waiter01',
  fullName: 'Demo Waiter',
  role: 'WAITER',
  permissions: [],
  active: true,
  createdAt: '2026-11-01T09:00:00Z',
};

const tokenResponse: TokenResponse = { accessToken: 'jwt-abc', tokenType: 'Bearer', expiresIn: 3600, user };

function jsonResponse(body: unknown, status = 200, type = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
}

function problemResponse(status: number, code: string, title: string) {
  return jsonResponse({ type: 'about:blank', title, status, code }, status, 'application/problem+json');
}

function setup(token: string | null, response: () => Promise<Response>) {
  const fetchImpl = vi.fn<typeof fetch>(() => response());
  const service = createHttpAuthService({ baseUrl: '/v1/', getAccessToken: () => token, fetchImpl });
  return { service, fetchImpl };
}

function requestOf(fetchImpl: ReturnType<typeof setup>['fetchImpl']) {
  const [url, init] = fetchImpl.mock.calls[0]!;
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
}

describe('createHttpAuthService', () => {
  describe('login', () => {
    it('posts only username and password as JSON to /auth/login and returns the TokenResponse', async () => {
      const { service, fetchImpl } = setup(null, async () => jsonResponse(tokenResponse));
      // A typed variable with an extra property: it is assignable to LoginRequest, but must not be sent.
      const credentials = { username: 'waiter01', password: 'S3cure-Passw0rd', remember: true };

      const result = await service.login(credentials);

      const { url, init, headers } = requestOf(fetchImpl);
      expect(url).toBe('/v1/auth/login');
      expect(init.method).toBe('POST');
      expect(init.body).toBe('{"username":"waiter01","password":"S3cure-Passw0rd"}');
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(result).toEqual(tokenResponse);
    });

    it('sends no bearer token, even when the token provider has one', async () => {
      const { service, fetchImpl } = setup('stale-token', async () => jsonResponse(tokenResponse));
      await service.login({ username: 'waiter01', password: 'S3cure-Passw0rd' });
      expect(requestOf(fetchImpl).headers.has('Authorization')).toBe(false);
    });

    it("passes the caller's AbortSignal to fetch", async () => {
      const { service, fetchImpl } = setup(null, async () => jsonResponse(tokenResponse));
      const controller = new AbortController();
      await service.login({ username: 'waiter01', password: 'S3cure-Passw0rd' }, { signal: controller.signal });
      expect(requestOf(fetchImpl).init.signal).toBe(controller.signal);
    });

    it('rejects a 401 with InvalidCredentialsError and keeps the status, code and Problem', async () => {
      const { service } = setup(null, async () => problemResponse(401, 'INVALID_CREDENTIALS', 'Invalid credentials'));

      const error = await service.login({ username: 'waiter01', password: 'wrong-password' }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(InvalidCredentialsError);
      expect(error).toBeInstanceOf(ApiProblemError);
      expect((error as InvalidCredentialsError).status).toBe(401);
      expect((error as InvalidCredentialsError).code).toBe('INVALID_CREDENTIALS');
      expect((error as InvalidCredentialsError).problem).toEqual({
        type: 'about:blank',
        title: 'Invalid credentials',
        status: 401,
        code: 'INVALID_CREDENTIALS',
      });
    });

    it('treats a 401 without Problem Details as invalid credentials too', async () => {
      const { service } = setup(null, async () => new Response('', { status: 401 }));
      const error = await service.login({ username: 'waiter01', password: 'wrong-password' }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InvalidCredentialsError);
      expect((error as InvalidCredentialsError).problem).toBeUndefined();
    });

    it.each([
      ['400', () => problemResponse(400, 'VALIDATION_FAILED', 'Bad request')],
      ['500', () => problemResponse(500, 'INTERNAL_ERROR', 'Internal server error')],
    ])('keeps a %s answer as a plain ApiProblemError', async (_status, response) => {
      const { service } = setup(null, async () => response());
      const error = await service.login({ username: 'waiter01', password: 'S3cure-Passw0rd' }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).not.toBeInstanceOf(InvalidCredentialsError);
    });
  });

  describe('getCurrentUser', () => {
    it('gets /auth/me with the bearer token from the provider and returns the User', async () => {
      const { service, fetchImpl } = setup('jwt-abc', async () => jsonResponse(user));

      const result = await service.getCurrentUser();

      const { url, init, headers } = requestOf(fetchImpl);
      expect(url).toBe('/v1/auth/me');
      expect(init.method).toBe('GET');
      expect(headers.get('Authorization')).toBe('Bearer jwt-abc');
      expect(result).toEqual(user);
    });

    it("passes the caller's AbortSignal to fetch", async () => {
      const { service, fetchImpl } = setup('jwt-abc', async () => jsonResponse(user));
      const controller = new AbortController();
      await service.getCurrentUser({ signal: controller.signal });
      expect(requestOf(fetchImpl).init.signal).toBe(controller.signal);
    });

    it('keeps a 401 as a plain ApiProblemError, not an invalid-credentials error', async () => {
      const { service } = setup('expired', async () => problemResponse(401, 'UNAUTHENTICATED', 'Unauthenticated'));

      const error = await service.getCurrentUser().catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).not.toBeInstanceOf(InvalidCredentialsError);
      expect((error as ApiProblemError).status).toBe(401);
      expect((error as ApiProblemError).code).toBe('UNAUTHENTICATED');
    });
  });
});
