import type { RequestOptions } from './ordersService';
import type { Role, User, UserPage, UserUpdate } from './types';

/** Query of `GET /users`. An absent filter means every role, or active and inactive accounts. */
export interface ListUsersQuery {
  page: number;
  size: number;
  role?: Role;
  active?: boolean;
}

/**
 * Staff accounts for the manager (`GET /users`, `GET` and `PUT /users/{userId}`, contract 0.5.0).
 * The contract's `POST /users` is not part of the Final release (#265), so there is no create.
 */
export interface UsersService {
  listUsers(query: ListUsersQuery, options?: RequestOptions): Promise<UserPage>;
  getUser(userId: string, options?: RequestOptions): Promise<User>;
  /** Changes `active`, `permissions` or both; `permissions` replaces the whole list. */
  updateUser(userId: string, update: UserUpdate, options?: RequestOptions): Promise<User>;
}

/** Only the parameters that are set, in contract order. */
export function userSearchParams(query: ListUsersQuery): URLSearchParams {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  if (query.role !== undefined) params.set('role', query.role);
  if (query.active !== undefined) params.set('active', String(query.active));
  return params;
}
