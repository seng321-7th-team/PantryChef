import { HttpStatus, Injectable } from '@nestjs/common';
import { pageOf, pageOffset, type Page, type PageRequest } from '../common/pagination/page';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import type { Permission, Role } from '../database/database.types';
import { readSnapshot } from '../database/snapshot';
import { normalizePermissions, UsersService, type UserProfile } from './users.service';

/** `GET /users` after the query DTO has validated it. */
export interface UserListRequest extends PageRequest {
  role?: Role;
  active?: boolean;
}

/** `UserPage` in api/openapi.yaml. */
export type UserPage = Page<UserProfile>;

/**
 * Staff administration for managers (S4-16, #283; contract 0.5.0, tag `Users`): list and read
 * staff accounts. Account creation, role changes and passwords are not part of the Final release
 * (S4-01, #265). The `MANAGER` role is checked by the controller's `@Roles`.
 */
@Injectable()
export class StaffService {
  constructor(
    private readonly database: DatabaseService,
    private readonly users: UsersService,
  ) {}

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

export function userNotFound(userId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `User ${userId} was not found.`,
  });
}
