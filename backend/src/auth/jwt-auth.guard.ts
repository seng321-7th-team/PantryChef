import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AccountAccessService } from './account-access.service';
import { unauthenticated } from './auth-problems';
import {
  isPermission,
  isRole,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from './authenticated-user';
import { IS_PUBLIC_KEY } from './decorators';
import { JWT_ALGORITHM } from './jwt-options';

/** `Authorization: Bearer <token>`; the scheme name is case-insensitive (RFC 9110). */
const BEARER = /^Bearer +(\S+) *$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function bearerTokenOf(authorization: string | undefined): string | undefined {
  return authorization === undefined ? undefined : BEARER.exec(authorization)?.[1];
}

/**
 * The claims PantryChef signs: `sub` (user ID), `role`, `permissions`, `iat`, `exp`.
 * Anything else, including a token without `exp`, is rejected.
 */
export function toAuthenticatedUser(payload: unknown): AuthenticatedUser | undefined {
  if (typeof payload !== 'object' || payload === null) {
    return undefined;
  }
  const { sub, role, permissions, exp } = payload as Record<string, unknown>;
  if (
    typeof sub !== 'string' ||
    !UUID.test(sub) ||
    !isRole(role) ||
    !Array.isArray(permissions) ||
    !permissions.every(isPermission) ||
    typeof exp !== 'number'
  ) {
    return undefined;
  }
  return { id: sub, role, permissions: [...new Set(permissions)] };
}

/**
 * Global guard (APP_GUARD, runs first): every route that is not `@Public()` needs a
 * valid HS256 access token of an account that exists and is active. After the token is verified,
 * the account is read from the database (AccountAccessService, ADR-013) and `request.user` gets the
 * role and permissions stored there, not those in the token. Any failure is the same
 * `401 UNAUTHENTICATED`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly accounts: AccountAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerTokenOf(request.headers.authorization);
    if (token === undefined) {
      throw unauthenticated();
    }

    let payload: unknown;
    try {
      // The algorithm list is always explicit: `alg: none`, HS512 and every other
      // algorithm are refused whatever the module defaults are.
      payload = await this.jwt.verifyAsync<Record<string, unknown>>(token, { algorithms: [JWT_ALGORITHM] });
    } catch {
      throw unauthenticated();
    }

    const verified = toAuthenticatedUser(payload);
    if (verified === undefined) {
      throw unauthenticated();
    }
    // A deactivated or deleted account is rejected like an invalid token (no new error code).
    const user = await this.accounts.currentUser(verified);
    if (user === undefined) {
      throw unauthenticated();
    }
    request.user = user;
    return true;
  }
}
