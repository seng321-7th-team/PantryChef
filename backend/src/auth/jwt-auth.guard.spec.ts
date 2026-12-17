import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { signTestToken, testJwtSecret, unsignedToken } from '../../test/support/auth-fixtures';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import type { AccountAccessService } from './account-access.service';
import type { AuthenticatedRequest, AuthenticatedUser } from './authenticated-user';
import { Public } from './decorators';
import { JwtAuthGuard, bearerTokenOf, toAuthenticatedUser } from './jwt-auth.guard';

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const CLAIMS = { sub: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] };

class ProtectedRoutes {
  list(): void {}

  @Public()
  open(): void {}
}

@Public()
class PublicController {
  any(): void {}
}

function contextFor(
  authorization: string | undefined,
  route: { handler: () => void; controller: object } = {
    handler: ProtectedRoutes.prototype.list,
    controller: ProtectedRoutes,
  },
) {
  const request = { headers: { authorization } } as unknown as AuthenticatedRequest;
  const context = {
    getHandler: () => route.handler,
    getClass: () => route.controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

type Accounts = Pick<AccountAccessService, 'currentUser'>;
type CurrentUserFn = AccountAccessService['currentUser'];

function accountsMock() {
  return jest.fn<ReturnType<CurrentUserFn>, Parameters<CurrentUserFn>>();
}

/** An account check that finds the token's account active, with the role and permissions of the token. */
function accountsEchoingToken() {
  return { currentUser: accountsMock().mockImplementation((verified) => Promise.resolve(verified)) };
}

/**
 * The guard gets a JwtService without module verify options, so these tests
 * show that the guard itself restricts the algorithm to HS256.
 */
function guard(accounts: Accounts = accountsEchoingToken()): JwtAuthGuard {
  return new JwtAuthGuard(new JwtService({ secret: testJwtSecret() }), new Reflector(), accounts as AccountAccessService);
}

async function expectUnauthenticated(authorization: string | undefined, accounts: Accounts = accountsEchoingToken()): Promise<void> {
  const { context, request } = contextFor(authorization);
  const error: unknown = await guard(accounts)
    .canActivate(context)
    .catch((e: unknown) => e);

  expect(error).toBeInstanceOf(ProblemException);
  expect((error as ProblemException).toProblem()).toEqual({
    type: '/problems/unauthenticated',
    title: 'Unauthenticated',
    status: 401,
    code: ErrorCode.UNAUTHENTICATED,
    detail: 'The access token is missing, invalid or expired.',
  });
  expect(request.user).toBeUndefined();
}

describe('JwtAuthGuard', () => {
  it('accepts a valid HS256 token and puts the user on the request', async () => {
    const token = await signTestToken(CLAIMS);
    const { context, request } = contextFor(`Bearer ${token}`);

    await expect(guard().canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] });
  });

  it.each(['bearer', 'BEARER', 'Bearer'])('accepts the scheme name %s in any case', async (scheme) => {
    const token = await signTestToken(CLAIMS);
    await expect(guard().canActivate(contextFor(`${scheme} ${token}`).context)).resolves.toBe(true);
  });

  it('lets a @Public() route through without a token', async () => {
    const route = { handler: ProtectedRoutes.prototype.open, controller: ProtectedRoutes };
    await expect(guard().canActivate(contextFor(undefined, route).context)).resolves.toBe(true);
  });

  it('lets every route of a @Public() controller through without a token', async () => {
    const route = { handler: PublicController.prototype.any, controller: PublicController };
    await expect(guard().canActivate(contextFor(undefined, route).context)).resolves.toBe(true);
  });

  describe('returns 401 UNAUTHENTICATED with the same detail for', () => {
    it('a missing Authorization header', async () => {
      await expectUnauthenticated(undefined);
    });

    it.each(['', 'Bearer', 'Bearer ', 'Basic dXNlcjpwYXNz', 'Token abc.def.ghi', 'Bearer a b'])(
      'a malformed header %p',
      async (header) => {
        await expectUnauthenticated(header);
      },
    );

    it('a token whose signature was changed', async () => {
      const token = await signTestToken(CLAIMS);
      const [header, payload, signature] = token.split('.');
      const tampered = signature.startsWith('A') ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;
      await expectUnauthenticated(`Bearer ${header}.${payload}.${tampered}`);
    });

    it('a token whose payload was changed', async () => {
      const token = await signTestToken(CLAIMS);
      const [header, , signature] = token.split('.');
      const forged = Buffer.from(JSON.stringify({ ...CLAIMS, role: 'MANAGER', exp: 4102444800 })).toString(
        'base64url',
      );
      await expectUnauthenticated(`Bearer ${header}.${forged}.${signature}`);
    });

    it('a token signed with another key', async () => {
      const other = await new JwtService({ secret: 'another-key-that-is-also-long-enough-0123' }).signAsync(
        CLAIMS,
        { algorithm: 'HS256', expiresIn: 600 },
      );
      await expectUnauthenticated(`Bearer ${other}`);
    });

    it('an expired token (exp in the past)', async () => {
      const now = Math.floor(Date.now() / 1000);
      const expired = await new JwtService({ secret: testJwtSecret() }).signAsync(
        { ...CLAIMS, iat: now - 7200, exp: now - 60 },
        { algorithm: 'HS256' },
      );
      await expectUnauthenticated(`Bearer ${expired}`);
    });

    it('a token with alg "none"', async () => {
      const now = Math.floor(Date.now() / 1000);
      await expectUnauthenticated(`Bearer ${unsignedToken({ ...CLAIMS, iat: now, exp: now + 600 })}`);
    });

    it('a token signed with HS512 and the same key', async () => {
      const hs512 = await signTestToken(CLAIMS, { algorithm: 'HS512' });
      await expectUnauthenticated(`Bearer ${hs512}`);
    });

    it.each([
      ['a role outside the enum', { ...CLAIMS, role: 'ADMIN' }],
      ['no role', { sub: USER_ID, permissions: [] }],
      ['permissions that are not an array', { ...CLAIMS, permissions: 'ORDER_LATE_CANCEL' }],
      ['a permission outside the enum', { ...CLAIMS, permissions: ['ORDER_DELETE'] }],
      ['no permissions claim', { sub: USER_ID, role: 'WAITER' }],
      ['a subject that is not a UUID', { ...CLAIMS, sub: 'waiter01' }],
      ['no subject', { role: 'WAITER', permissions: [] }],
    ])('a validly signed token with %s', async (_name, claims) => {
      await expectUnauthenticated(`Bearer ${await signTestToken(claims)}`);
    });

    it('a validly signed token without exp', async () => {
      const token = await new JwtService({ secret: testJwtSecret() }).signAsync(CLAIMS, { algorithm: 'HS256' });
      await expectUnauthenticated(`Bearer ${token}`);
    });
  });
});

describe('JwtAuthGuard account check (ADR-013, S4-16)', () => {
  const DATABASE_STATE: AuthenticatedUser = { id: USER_ID, role: 'CHEF', permissions: [] };

  it('passes the verified token to the account check and puts the database role and permissions on the request', async () => {
    const accounts = { currentUser: accountsMock().mockResolvedValue(DATABASE_STATE) };
    const { context, request } = contextFor(`Bearer ${await signTestToken(CLAIMS)}`);

    await expect(guard(accounts).canActivate(context)).resolves.toBe(true);

    expect(accounts.currentUser).toHaveBeenCalledTimes(1);
    expect(accounts.currentUser).toHaveBeenCalledWith({ id: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] });
    expect(request.user).toEqual(DATABASE_STATE);
  });

  it('returns the same 401 UNAUTHENTICATED when the account is missing or inactive', async () => {
    const accounts = { currentUser: accountsMock().mockResolvedValue(undefined) };

    await expectUnauthenticated(`Bearer ${await signTestToken(CLAIMS)}`, accounts);

    expect(accounts.currentUser).toHaveBeenCalledTimes(1);
  });

  it('does not read the account for a @Public() route or a rejected token', async () => {
    const accounts = accountsEchoingToken();
    const route = { handler: ProtectedRoutes.prototype.open, controller: ProtectedRoutes };

    await expect(guard(accounts).canActivate(contextFor(undefined, route).context)).resolves.toBe(true);
    await expectUnauthenticated('Bearer not-a-jwt', accounts);
    await expectUnauthenticated(`Bearer ${await signTestToken({ ...CLAIMS, role: 'ADMIN' })}`, accounts);

    expect(accounts.currentUser).not.toHaveBeenCalled();
  });

  it('lets a database error reach the exception filter instead of turning it into 401', async () => {
    const failure = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
    const accounts = { currentUser: accountsMock().mockRejectedValue(failure) };
    const { context, request } = contextFor(`Bearer ${await signTestToken(CLAIMS)}`);

    await expect(guard(accounts).canActivate(context)).rejects.toBe(failure);
    expect(request.user).toBeUndefined();
  });
});

describe('bearerTokenOf', () => {
  it('returns the token after the scheme', () => {
    expect(bearerTokenOf('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(bearerTokenOf('bearer   abc.def.ghi ')).toBe('abc.def.ghi');
    expect(bearerTokenOf(undefined)).toBeUndefined();
    expect(bearerTokenOf('Bearerabc')).toBeUndefined();
  });
});

describe('toAuthenticatedUser', () => {
  it('removes duplicate permissions', () => {
    expect(
      toAuthenticatedUser({ ...CLAIMS, permissions: ['ORDER_LATE_CANCEL', 'ORDER_LATE_CANCEL'], exp: 1 }),
    ).toEqual({ id: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] });
  });

  it.each([null, 'token', 42])('rejects the payload %p', (payload) => {
    expect(toAuthenticatedUser(payload)).toBeUndefined();
  });
});
