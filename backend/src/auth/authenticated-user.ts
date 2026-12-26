import type { Request } from 'express';
import type { Permission, Role } from '../database/database.types';

/** `Role` enum in api/openapi.yaml. */
export const ROLES: readonly Role[] = ['WAITER', 'CHEF', 'MANAGER'];

/** `Permission` enum in api/openapi.yaml. */
export const PERMISSIONS: readonly Permission[] = ['ORDER_LATE_CANCEL'];

/**
 * The caller of a protected route (ADR-006, ADR-013). The ID comes from a verified access
 * token; role and permissions are read from the database on every request
 * (AccountAccessService), so a change applies from the user's next request.
 * Read it with `@CurrentUser()`.
 */
export interface AuthenticatedUser {
  id: string;
  role: Role;
  permissions: readonly Permission[];
}

/** Express request after JwtAuthGuard has accepted the token. */
export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value);
}

export function hasPermission(user: AuthenticatedUser, permission: Permission): boolean {
  return user.permissions.includes(permission);
}

/**
 * Late cancellation (`PREPARING` or `READY` → `CANCELLED`, ADR-006, D-12): a MANAGER,
 * or a WAITER with `ORDER_LATE_CANCEL`. The permission does nothing for other roles.
 * S3-18 throws `LATE_CANCEL_NOT_PERMITTED` when this is false.
 */
export function canLateCancel(user: AuthenticatedUser): boolean {
  return user.role === 'MANAGER' || (user.role === 'WAITER' && hasPermission(user, 'ORDER_LATE_CANCEL'));
}
