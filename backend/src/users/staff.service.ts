import { HttpStatus, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { pageOf, pageOffset, type Page, type PageRequest } from '../common/pagination/page';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import type { Database, Permission, Role } from '../database/database.types';
import { readSnapshot } from '../database/snapshot';
import { runInTransaction } from '../database/transaction';
import type { UserUpdateInput } from './dto/update-user.dto';
import { normalizePermissions, UsersService, type UserProfile } from './users.service';

/** `ORDER_LATE_CANCEL` is meaningful only for a waiter (ADR-006); contract 0.5.0 `UserUpdate.permissions`. */
const WAITER_ONLY_PERMISSIONS: readonly Permission[] = ['ORDER_LATE_CANCEL'];

/** `GET /users` after the query DTO has validated it. */
export interface UserListRequest extends PageRequest {
  role?: Role;
  active?: boolean;
}

/** `UserPage` in api/openapi.yaml. */
export type UserPage = Page<UserProfile>;

/**
 * Staff administration for managers (S4-16, #283; contract 0.5.0, tag `Users`): list and read
 * staff accounts, change their active status and their permissions. Account creation, role
 * changes and passwords are not part of the Final release (S4-01, #265), and accounts are never
 * deleted (ADR-008). The `MANAGER` role is checked by the controller's `@Roles`.
 */
@Injectable()
export class StaffService {
  constructor(
    private readonly database: DatabaseService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  /**
   * `PUT /users/{userId}`: changes `active`, the permission set, or both, in one transaction.
   *
   * Lock order: a request with `active: false` first locks every active manager in `id` order
   * (`FOR UPDATE`), then the target row (already held when the target is one of them); any other
   * request locks only the target row. Every transaction that can deactivate a manager therefore
   * takes its locks in the same order, so two managers who deactivate each other at the same time
   * do not deadlock: the second waits for the first, then no longer sees the first one's target as
   * active (READ COMMITTED re-checks a row after the wait) and counts it out.
   *
   * 1. No target row is `404 RESOURCE_NOT_FOUND`.
   * 2. `ORDER_LATE_CANCEL` for a user whose role is not `WAITER` is `422 VALIDATION_FAILED` on
   *    `permissions`.
   * 3. `active: false` for the caller's own account is `409 CANNOT_DEACTIVATE_SELF`.
   * 4. Deactivating an active manager is `409 LAST_ACTIVE_MANAGER` unless another of the locked
   *    active managers stays active.
   *
   * `permissions` replaces the whole set: removed permissions are deleted from `user_permissions`
   * (rows that nothing references) and new ones inserted. Each real change writes one audit entry in
   * the same transaction, with the old and new values (`USER_STATUS_CHANGED`,
   * `USER_PERMISSIONS_CHANGED`). A request that changes nothing writes nothing and returns the
   * current state. Every error leaves the account unchanged.
   */
  updateUser(userId: string, input: UserUpdateInput, actorId: string): Promise<UserProfile> {
    return runInTransaction(this.database.db, async (tx) => {
      const activeManagers = input.active === false ? await this.lockActiveManagers(tx) : [];
      const target = await tx
        .selectFrom('users')
        .select(['id', 'username', 'full_name', 'role', 'active', 'created_at'])
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirst();
      if (target === undefined) {
        throw userNotFound(userId);
      }
      const currentPermissions = await this.permissionsOf(tx, target.id);

      const nextPermissions = input.permissions === undefined ? currentPermissions : normalizePermissions(input.permissions);
      if (target.role !== 'WAITER' && nextPermissions.some((permission) => WAITER_ONLY_PERMISSIONS.includes(permission))) {
        throw permissionNotApplicable();
      }
      if (input.active === false && target.id === actorId) {
        throw cannotDeactivateSelf();
      }

      const nextActive = input.active ?? target.active;
      const statusChanges = nextActive !== target.active;
      // `statusChanges && !nextActive` implies `active: false`, so the managers are locked.
      if (statusChanges && !nextActive && target.role === 'MANAGER' && !activeManagers.some((id) => id !== target.id)) {
        throw lastActiveManager();
      }
      const permissionsChange = !samePermissions(currentPermissions, nextPermissions);

      if (statusChanges) {
        await tx.updateTable('users').set({ active: nextActive }).where('id', '=', target.id).execute();
        await this.audit.record(tx, {
          action: 'USER_STATUS_CHANGED',
          entityType: 'USER',
          entityId: target.id,
          actorId,
          details: { previousActive: target.active, active: nextActive },
        });
      }
      if (permissionsChange) {
        await this.replacePermissions(tx, target.id, currentPermissions, nextPermissions);
        await this.audit.record(tx, {
          action: 'USER_PERMISSIONS_CHANGED',
          entityType: 'USER',
          entityId: target.id,
          actorId,
          details: { previousPermissions: currentPermissions, permissions: nextPermissions },
        });
      }

      return {
        id: target.id,
        username: target.username,
        fullName: target.full_name,
        role: target.role,
        permissions: nextPermissions,
        active: nextActive,
        createdAt: new Date(target.created_at).toISOString(),
      };
    });
  }

  private async permissionsOf(tx: Transaction<Database>, userId: string): Promise<Permission[]> {
    const rows = await tx.selectFrom('user_permissions').select('permission').where('user_id', '=', userId).execute();
    return normalizePermissions(rows.map((row) => row.permission));
  }

  /**
   * Locks the active managers in `id` order and returns their IDs. A row deactivated by a
   * transaction that committed while this one waited no longer matches `active = true` and is
   * left out (READ COMMITTED re-checks the row after the wait).
   */
  private async lockActiveManagers(tx: Transaction<Database>): Promise<string[]> {
    const managers = await tx
      .selectFrom('users')
      .select('id')
      .where('role', '=', 'MANAGER')
      .where('active', '=', true)
      .orderBy('id')
      .forUpdate()
      .execute();
    return managers.map((manager) => manager.id);
  }

  private async replacePermissions(
    tx: Transaction<Database>,
    userId: string,
    current: readonly Permission[],
    next: readonly Permission[],
  ): Promise<void> {
    const removed = current.filter((permission) => !next.includes(permission));
    const added = next.filter((permission) => !current.includes(permission));
    if (removed.length > 0) {
      await tx.deleteFrom('user_permissions').where('user_id', '=', userId).where('permission', 'in', removed).execute();
    }
    if (added.length > 0) {
      await tx
        .insertInto('user_permissions')
        .values(added.map((permission) => ({ user_id: userId, permission })))
        .execute();
    }
  }

  /**
   * `GET /users`: one page of accounts, inactive ones included unless `active` is given, ordered by
   * `username` (unique), so pages never overlap. Count, page and permissions are read on one
   * snapshot, so they always agree.
   */
  listUsers(request: UserListRequest): Promise<UserPage> {
    return readSnapshot(this.database.db, async (tx) => {
      let query = tx.selectFrom('users');
      if (request.role !== undefined) {
        query = query.where('role', '=', request.role);
      }
      if (request.active !== undefined) {
        query = query.where('active', '=', request.active);
      }

      const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
      const rows = await query
        .select(['id', 'username', 'full_name', 'role', 'active', 'created_at'])
        .orderBy('username')
        .limit(request.size)
        .offset(pageOffset(request))
        .execute();

      const permissions = new Map<string, Permission[]>();
      if (rows.length > 0) {
        const grants = await tx
          .selectFrom('user_permissions')
          .select(['user_id', 'permission'])
          .where(
            'user_id',
            'in',
            rows.map((row) => row.id),
          )
          .execute();
        for (const grant of grants) {
          permissions.set(grant.user_id, [...(permissions.get(grant.user_id) ?? []), grant.permission]);
        }
      }

      const items = rows.map(
        (row): UserProfile => ({
          id: row.id,
          username: row.username,
          fullName: row.full_name,
          role: row.role,
          permissions: normalizePermissions(permissions.get(row.id) ?? []),
          active: row.active,
          createdAt: new Date(row.created_at).toISOString(),
        }),
      );
      return pageOf(items, request, Number(count.total));
    });
  }

  /** `GET /users/{userId}`: the account, active or not; `404 RESOURCE_NOT_FOUND` when no account has this ID. */
  async getUser(userId: string): Promise<UserProfile> {
    const profile = await this.users.findProfileById(userId);
    if (profile === undefined) {
      throw userNotFound(userId);
    }
    return profile;
  }
}

/** Both lists are sorted and without duplicates (`normalizePermissions`). */
function samePermissions(left: readonly Permission[], right: readonly Permission[]): boolean {
  return left.length === right.length && left.every((permission, index) => permission === right[index]);
}

export function userNotFound(userId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `User ${userId} was not found.`,
  });
}

/** The `permissionNotApplicable` example of contract 0.5.0. */
function permissionNotApplicable(): ProblemException {
  return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.VALIDATION_FAILED, 'Validation failed', {
    detail: 'One or more fields are invalid.',
    errors: [{ field: 'permissions', message: 'ORDER_LATE_CANCEL can only be given to a WAITER.' }],
  });
}

/** The `cannotDeactivateSelf` example of contract 0.5.0. */
function cannotDeactivateSelf(): ProblemException {
  return new ProblemException(HttpStatus.CONFLICT, ErrorCode.CANNOT_DEACTIVATE_SELF, 'Cannot deactivate own account', {
    detail: 'A manager cannot deactivate their own account.',
  });
}

/** The `lastActiveManager` example of contract 0.5.0. */
function lastActiveManager(): ProblemException {
  return new ProblemException(HttpStatus.CONFLICT, ErrorCode.LAST_ACTIVE_MANAGER, 'Last active manager', {
    detail: 'The last active manager cannot be deactivated.',
  });
}
