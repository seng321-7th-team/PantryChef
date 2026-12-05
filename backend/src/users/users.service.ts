import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Permission, Role } from '../database/database.types';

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
  return [...new Set(permissions.filter((p): p is Permission => p !== null))].sort();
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
 * Read-only access to staff accounts (ADR-002: the Users module owns `users` and
 * `user_permissions`). Accounts are provisioned by seed data in the MVP; there is
 * no /users API yet (x-mvp-scope: final).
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

  /** The `User` profile, or undefined when no account has this ID. */
  async findProfileById(id: string): Promise<UserProfile | undefined> {
    const rows = await this.selectAccountRows().where('users.id', '=', id).execute();
    return toAccount(rows)?.profile;
  }
}
