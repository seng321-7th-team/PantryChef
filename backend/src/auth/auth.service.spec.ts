import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { FAST_SCRYPT, testJwtSecret, tokenHeader, WAITER } from '../../test/support/auth-fixtures';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import type { EnvironmentVariables } from '../config/environment';
import type { UserAccount, UserProfile, UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { hashPassword } from './password-hash';
import * as passwordHash from './password-hash';

const PROFILE: UserProfile = {
  id: WAITER.id,
  username: WAITER.username,
  fullName: WAITER.fullName,
  role: 'WAITER',
  permissions: ['ORDER_LATE_CANCEL'],
  active: true,
  createdAt: '2026-11-01T09:00:00.000Z',
};

let storedHash: string;

beforeAll(async () => {
  storedHash = await hashPassword(WAITER.password, FAST_SCRYPT);
});

afterEach(() => jest.restoreAllMocks());

function setup(account: UserAccount | undefined, profile: UserProfile | undefined = account?.profile) {
  const users = {
    findByUsername: jest.fn().mockResolvedValue(account),
    findProfileById: jest.fn().mockResolvedValue(profile),
  };
  const jwt = new JwtService({ secret: testJwtSecret() });
  const config = { get: jest.fn().mockReturnValue(900) } as unknown as ConfigService<EnvironmentVariables, true>;
  const service = new AuthService(users as unknown as UsersService, jwt, config);
  return { service, users, jwt };
}

async function problemOf(promise: Promise<unknown>) {
  const error: unknown = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ProblemException);
  return (error as ProblemException).toProblem();
}

describe('AuthService.login', () => {
  it('returns a Bearer token with the configured lifetime and the User profile', async () => {
    const { service, jwt, users } = setup({ profile: PROFILE, passwordHash: storedHash });

    const response = await service.login(WAITER.username, WAITER.password);

    expect(users.findByUsername).toHaveBeenCalledWith('waiter01');
    expect(response).toEqual({
      accessToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 900,
      user: PROFILE,
    });
    expect(JSON.stringify(response)).not.toContain('scrypt');
    expect(JSON.stringify(response)).not.toMatch(/password/i);

    expect(tokenHeader(response.accessToken)).toMatchObject({ alg: 'HS256', typ: 'JWT' });
    const claims = await jwt.verifyAsync<Record<string, unknown>>(response.accessToken, { algorithms: ['HS256'] });
    expect(claims).toEqual({
      sub: WAITER.id,
      role: 'WAITER',
      permissions: ['ORDER_LATE_CANCEL'],
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect((claims.exp as number) - (claims.iat as number)).toBe(900);
  });

  describe('gives the same 401 INVALID_CREDENTIALS for every failure', () => {
    const expected = {
      type: '/problems/invalid-credentials',
      title: 'Invalid credentials',
      status: 401,
      code: ErrorCode.INVALID_CREDENTIALS,
      detail: 'Invalid username or password, or the account is inactive.',
    };

    it('a wrong password', async () => {
      const { service } = setup({ profile: PROFILE, passwordHash: storedHash });
      await expect(problemOf(service.login(WAITER.username, 'Wrong-Passw0rd'))).resolves.toEqual(expected);
    });

    it('an unknown username, after checking a password against a dummy hash', async () => {
      const verify = jest.spyOn(passwordHash, 'verifyPassword');
      const { service } = setup(undefined);

      await expect(problemOf(service.login('nobody', WAITER.password))).resolves.toEqual(expected);

      expect(verify).toHaveBeenCalledTimes(1);
      const [password, dummy] = verify.mock.calls[0];
      expect(password).toBe(WAITER.password);
      // Same cost as a real account hashed with the defaults.
      expect(dummy).toMatch(/^\$scrypt\$ln=15,r=8,p=3\$/);
    });

    it('an inactive account, even with the right password', async () => {
      const { service } = setup({ profile: { ...PROFILE, active: false }, passwordHash: storedHash });
      await expect(problemOf(service.login(WAITER.username, WAITER.password))).resolves.toEqual(expected);
    });

    it('a username that differs only in case (no normalisation)', async () => {
      const { service, users } = setup(undefined);
      await expect(problemOf(service.login('Waiter01', WAITER.password))).resolves.toEqual(expected);
      expect(users.findByUsername).toHaveBeenCalledWith('Waiter01');
    });
  });

  it('checks the password for an inactive account too, so timing does not reveal it', async () => {
    const verify = jest.spyOn(passwordHash, 'verifyPassword');
    const { service } = setup({ profile: { ...PROFILE, active: false }, passwordHash: storedHash });

    await service.login(WAITER.username, WAITER.password).catch(() => undefined);

    expect(verify).toHaveBeenCalledWith(WAITER.password, storedHash);
  });
});

describe('AuthService.currentUser', () => {
  const caller = { id: WAITER.id, role: 'WAITER' as const, permissions: [] };

  it('returns the current profile from the database', async () => {
    const { service, users } = setup(undefined, PROFILE);

    await expect(service.currentUser(caller)).resolves.toEqual(PROFILE);
    expect(users.findProfileById).toHaveBeenCalledWith(WAITER.id);
  });

  it.each([
    ['no longer exists', undefined],
    ['is inactive', { ...PROFILE, active: false }],
  ])('returns 401 UNAUTHENTICATED when the account %s', async (_name, profile) => {
    const { service } = setup(undefined, profile);

    await expect(problemOf(service.currentUser(caller))).resolves.toMatchObject({
      status: 401,
      code: ErrorCode.UNAUTHENTICATED,
      detail: 'The access token is missing, invalid or expired.',
    });
  });
});
