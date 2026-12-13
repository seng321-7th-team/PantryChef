import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import type { Role } from '../database/database.types';
import type { AuthenticatedUser } from './authenticated-user';
import { Public, Roles } from './decorators';
import { RolesGuard } from './roles.guard';

class OrderRoutes {
  @Roles('WAITER')
  create(): void {}

  @Roles('CHEF')
  changeStatus(): void {}

  @Roles('WAITER', 'MANAGER')
  cancel(): void {}

  view(): void {}

  @Public()
  @Roles('MANAGER')
  misconfigured(): void {}
}

@Roles('MANAGER')
class AuditRoutes {
  list(): void {}

  @Roles('CHEF')
  override(): void {}
}

function contextFor(handler: () => void, controller: object, user?: AuthenticatedUser): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

function caller(role: Role): AuthenticatedUser {
  return { id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01', role, permissions: [] };
}

function outcome(handler: () => void, controller: object, user?: AuthenticatedUser): true | number {
  try {
    return new RolesGuard(new Reflector()).canActivate(contextFor(handler, controller, user)) as true;
  } catch (error) {
    expect(error).toBeInstanceOf(ProblemException);
    const problem = (error as ProblemException).toProblem();
    if (problem.status === 403) {
      expect(problem.code).toBe(ErrorCode.FORBIDDEN);
    }
    return problem.status;
  }
}

const ALL_ROLES: Role[] = ['WAITER', 'CHEF', 'MANAGER'];

describe('RolesGuard', () => {
  it.each([
    ['@Roles(WAITER)', OrderRoutes.prototype.create, OrderRoutes, ['WAITER']],
    ['@Roles(CHEF)', OrderRoutes.prototype.changeStatus, OrderRoutes, ['CHEF']],
    ['@Roles(WAITER, MANAGER)', OrderRoutes.prototype.cancel, OrderRoutes, ['WAITER', 'MANAGER']],
    ['@Roles(MANAGER) on the controller', AuditRoutes.prototype.list, AuditRoutes, ['MANAGER']],
    ['@Roles(CHEF) on a method overrides the controller', AuditRoutes.prototype.override, AuditRoutes, ['CHEF']],
  ] as const)('%s allows exactly the listed roles', (_name, handler, controller, allowed) => {
    for (const role of ALL_ROLES) {
      const expected = (allowed as readonly Role[]).includes(role) ? true : 403;
      expect([role, outcome(handler, controller, caller(role))]).toEqual([role, expected]);
    }
  });

  it.each(ALL_ROLES)('lets %s through a route without @Roles', (role) => {
    expect(outcome(OrderRoutes.prototype.view, OrderRoutes, caller(role))).toBe(true);
  });

  it('returns 401 when a @Roles route has no authenticated user', () => {
    expect(outcome(OrderRoutes.prototype.misconfigured, OrderRoutes)).toBe(401);
  });
});
