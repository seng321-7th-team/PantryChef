import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../database/database.types';
import { forbidden, unauthenticated } from './auth-problems';
import type { AuthenticatedRequest } from './authenticated-user';
import { ROLES_KEY } from './decorators';

/**
 * Global guard (APP_GUARD, runs after JwtAuthGuard): a route with `@Roles(...)`
 * returns `403 FORBIDDEN` to every other role. Routes without `@Roles` are open to
 * any authenticated user. Permission checks such as `canLateCancel` stay in the
 * services, because they depend on the order's state.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<readonly Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles === undefined) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user === undefined) {
      // Only possible on a route that is both @Public() and @Roles(...).
      throw unauthenticated();
    }
    if (!roles.includes(user.role)) {
      throw forbidden();
    }
    return true;
  }
}
