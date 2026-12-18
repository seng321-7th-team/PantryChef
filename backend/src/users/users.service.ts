import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { compareCodeUnits } from '../common/sort/compare-code-units';
import { DatabaseService } from '../database/database.service';
import type { Database, Permission, Role } from '../database/database.types';

/** `UserSummary` schema in api/openapi.yaml: who created or changed something. */
export interface UserSummary {
  id: string;
  username: string;
  fullName: string;
}

/** `User` schema in api/openapi.yaml. Never carries the password hash. */
export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  /** Sorted, without duplicates (`uniqueItems`). */
  permissions: Permission[];
  active: boolean;
  /** ISO 8601 date-time. */
  createdAt: string;
}

/**
 * What the per-request account check needs (ADR-013, S4-16): role, permissions and active status
 * as the database holds them now. No name and no password hash.
 */
export interface AccountAccess {
  id: string;
  role: Role;
  /** Sorted, without duplicates. */
  permissions: Permission[];
  active: boolean;
}

/** A profile together with its stored password hash. Only AuthService uses this. */
export interface UserAccount {
  profile: UserProfile;
  passwordHash: string;
}

/** One `users` row joined with one of its `user_permissions` rows (or none). */
interface UserPermissionRow {
  id: string;
  username: string;
  full_name: string;
  password_hash: string;
  role: Role;
  active: boolean;
  created_at: Date;
  permission: Permission | null;
}

/** Sorted and without duplicates, as the contract's `uniqueItems` asks. */
export function normalizePermissions(permissions: readonly (Permission | null)[]): Permission[] {
  return [...new Set(permissions.filter((p): p is Permission => p !== null))].sort(compareCodeUnits);
}

function toAccount(rows: UserPermissionRow[]): UserAccount | undefined {
  const [first] = rows;
  if (first === undefined) {
    return undefined;
  }
  return {
    passwordHash: first.password_hash,
    profile: {
      id: first.id,
      username: first.username,
      fullName: first.full_name,
      role: first.role,
      permissions: normalizePermissions(rows.map((row) => row.permission)),
      active: first.active,
      createdAt: new Date(first.created_at).toISOString(),
    },
  };
}

/**
 * Read access to staff accounts for other modules (ADR-002: the Users module owns `users` and
 * `user_permissions`). Accounts are provisioned by seed data; the manager operations of the
 * `/users` API are in StaffService (S4-16, #283).
 */
@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}

  private selectAccountRows() {
    return this.database.db
      .selectFrom('users')
      .leftJoin('user_permissions', 'user_permissions.user_id', 'users.id')
      .select([
        'users.id',
        'users.username',
        'users.full_name',
        'users.password_hash',
        'users.role',
        'users.active',
        'users.created_at',
        'user_permissions.permission',
      ])
      .orderBy('user_permissions.permission');
  }

  /**
   * Exact, case-sensitive match on `username`. Includes the password hash, so only
   * AuthService may call it.
   */
  async findByUsername(username: string): Promise<UserAccount | undefined> {
    const rows = await this.selectAccountRows().where('users.username', '=', username).execute();
    return toAccount(rows);
  }

  /**
   * Role, permissions and active status of one account, read with one query by primary key
   * (`users` ⟕ `user_permissions`). Undefined when no account has this ID. The global
   * JwtAuthGuard calls it on every protected request.
   */
  async findAccessById(id: string): Promise<AccountAccess | undefined> {
    const rows = await this.database.db
      .selectFrom('users')
      .leftJoin('user_permissions', 'user_permissions.user_id', 'users.id')
      .select(['users.id', 'users.role', 'users.active', 'user_permissions.permission'])
      .where('users.id', '=', id)
      .execute();
    const [first] = rows;
    if (first === undefined) {
      return undefined;
    }
    return {
      id: first.id,
      role: first.role,
      permissions: normalizePermissions(rows.map((row) => row.permission)),
      active: first.active,
    };
  }

  /** The `User` profile, or undefined when no account has this ID. */
  async findProfileById(id: string): Promise<UserProfile | undefined> {
    const rows = await this.selectAccountRows().where('users.id', '=', id).execute();
    return toAccount(rows)?.profile;
  }

  /**
   * `UserSummary` of every given user ID, in one query, keyed by ID. Inactive accounts are
   * included, because they still appear in history. IDs without an account are missing from
   * the map. `executor` is the caller's transaction, or `database.db` outside one.
   */
  async findSummaries(executor: Kysely<Database>, ids: Iterable<string>): Promise<Map<string, UserSummary>> {
    const uniqueIds = [...new Set(ids)];
    const summaries = new Map<string, UserSummary>();
    if (uniqueIds.length === 0) {
      return summaries;
    }
    const rows = await executor
      .selectFrom('users')
      .select(['users.id', 'users.username', 'users.full_name'])
      .where('users.id', 'in', uniqueIds)
      .execute();
    for (const row of rows) {
      summaries.set(row.id, { id: row.id, username: row.username, fullName: row.full_name });
    }
    return summaries;
  }
}
