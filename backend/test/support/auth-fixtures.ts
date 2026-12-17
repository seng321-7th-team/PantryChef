import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import type { CompiledQuery } from 'kysely';
import type { AccountAccessService } from '../../src/auth/account-access.service';
import type { AuthenticatedUser } from '../../src/auth/authenticated-user';
import { hashPassword } from '../../src/auth/password-hash';
import type { Permission, Role } from '../../src/database/database.types';

/** Cheap scrypt parameters for tests only (see HashPasswordOptions.params). */
export const FAST_SCRYPT = { params: { ln: 10, r: 1, p: 1 } } as const;

/** The key test/setup-env.ts puts in JWT_SECRET. */
export function testJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret === undefined) {
    throw new Error('test/setup-env.ts did not set JWT_SECRET');
  }
  return secret;
}

export interface FakeUser {
  id: string;
  username: string;
  fullName: string;
  password: string;
  role: Role;
  permissions: Permission[];
  active: boolean;
  createdAt: Date;
}

export const WAITER: FakeUser = {
  id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
  username: 'waiter01',
  fullName: 'Demo Waiter',
  password: 'S3cure-Passw0rd',
  role: 'WAITER',
  permissions: [],
  active: true,
  createdAt: new Date('2026-11-01T09:00:00Z'),
};

/** Rows as the `users` ⟕ `user_permissions` query in UsersService returns them. */
export async function accountRows(user: FakeUser): Promise<Record<string, unknown>[]> {
  const base = {
    id: user.id,
    username: user.username,
    full_name: user.fullName,
    password_hash: await hashPassword(user.password, FAST_SCRYPT),
    role: user.role,
    active: user.active,
    created_at: user.createdAt,
  };
  return user.permissions.length === 0
    ? [{ ...base, permission: null }]
    : user.permissions.map((permission) => ({ ...base, permission }));
}

/**
 * Answers UsersService queries like PostgreSQL would for the given accounts:
 * `where "users"."username" = $1` or `where "users"."id" = $1`.
 */
export function usersTable(accounts: Record<string, unknown>[][]) {
  return (query: CompiledQuery): readonly unknown[] => {
    const [value] = query.parameters;
    if (query.sql.includes('"users"."username" = $1')) {
      return accounts.find((rows) => rows[0].username === value) ?? [];
    }
    if (query.sql.includes('"users"."id" = $1')) {
      return accounts.find((rows) => rows[0].id === value) ?? [];
    }
    return [];
  };
}

/**
 * Stands in for AccountAccessService in HTTP tests that run on a fake database: the token's
 * account exists, is active and has the role and permissions written in the token. Tests on
 * PostgreSQL and the tests of the account check itself use the real service.
 */
export const TOKEN_CLAIMS_ACCOUNTS: Pick<AccountAccessService, 'currentUser'> = {
  currentUser: (verified: AuthenticatedUser) => Promise.resolve(verified),
};

/** Signs a token the way AuthService does, unless the options say otherwise. */
export function signTestToken(
  payload: Record<string, unknown>,
  options: JwtSignOptions = {},
): Promise<string> {
  return new JwtService({ secret: testJwtSecret() }).signAsync(payload, {
    algorithm: 'HS256',
    expiresIn: 600,
    ...options,
  });
}

/** A token with `alg: none` and no signature. */
export function unsignedToken(payload: Record<string, unknown>): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.`;
}

/** Decodes the JOSE header of a compact JWT. */
export function tokenHeader(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8')) as Record<string, unknown>;
}
