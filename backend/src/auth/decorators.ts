import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Role } from '../database/database.types';
import type { AuthenticatedRequest, AuthenticatedUser } from './authenticated-user';

export const IS_PUBLIC_KEY = 'pantrychef:isPublic';
export const ROLES_KEY = 'pantrychef:roles';

/**
 * Opens a route (or every route of a controller) to callers without an access
 * token, like `security: []` in api/openapi.yaml. Every other route requires one.
 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Allows only the given roles; others get `403 FORBIDDEN`. Without `@Roles`, any
 * authenticated user may call the route. A method's list replaces its controller's.
 */
export const Roles = (...roles: [Role, ...Role[]]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

/** The authenticated caller (`AuthenticatedUser`). Only valid on routes that are not `@Public()`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user === undefined) {
      throw new Error('@CurrentUser() is used on a route that JwtAuthGuard did not authenticate.');
    }
    return user;
  },
);
