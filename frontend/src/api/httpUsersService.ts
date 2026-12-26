import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import { isPageEnvelope } from './inventoryService';
import type { User, UserPage, UserUpdate } from './types';
import { userSearchParams, type UsersService } from './usersService';

const ROLES: ReadonlySet<unknown> = new Set(['WAITER', 'CHEF', 'MANAGER']);

/**
 * The fields of `User` (contract 0.5.0) that the screen relies on.
 *
 * The permission check is strict on purpose: `ORDER_LATE_CANCEL` is the only permission in the
 * contract. A new one makes the list fail as an unexpected response instead of being shown wrongly,
 * so it has to be added here together with the contract change.
 */
function isUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null) return false;
  const user = value as Record<string, unknown>;
  return (
    typeof user.id === 'string' &&
    typeof user.username === 'string' &&
    typeof user.fullName === 'string' &&
    ROLES.has(user.role) &&
    Array.isArray(user.permissions) &&
    user.permissions.every((permission) => permission === 'ORDER_LATE_CANCEL') &&
    typeof user.active === 'boolean' &&
    typeof user.createdAt === 'string'
  );
}

/**
 * `GET /users`, `GET /users/{userId}` and `PUT /users/{userId}` (MANAGER) through the shared client,
 * so a session passes the same token, request identity and 401 handling as for the other services.
 */
export function createHttpUsersService(options: HttpClientOptions): UsersService {
  const { request } = createHttpClient(options);
  const path = (userId: string) => `/users/${encodeURIComponent(userId)}`;

  function oneUser(body: unknown, userId: string): User {
    if (!isUser(body) || body.id !== userId) throw new UnexpectedResponseError(200, 'Expected the staff account');
    return body;
  }

  return {
    async listUsers(query, requestOptions) {
      const body = await request<unknown>(`/users?${userSearchParams(query).toString()}`, { method: 'GET' }, requestOptions?.signal);
      if (!isPageEnvelope(body) || !body.items.every(isUser)) {
        throw new UnexpectedResponseError(200, 'Expected a page of staff accounts');
      }
      return body as unknown as UserPage;
    },
    async getUser(userId, requestOptions) {
      return oneUser(await request<unknown>(path(userId), { method: 'GET' }, requestOptions?.signal), userId);
    },
    /**
     * The body has only the fields of `UserUpdate` that are set (the API rejects any other field
     * with 422). A `200` whose body isn't the account is an `UnexpectedResponseError` with status
     * 200, which counts as "may have been saved".
     */
    async updateUser(userId, update, requestOptions) {
      const body: UserUpdate = {};
      if (update.active !== undefined) body.active = update.active;
      if (update.permissions !== undefined) body.permissions = update.permissions;
      const saved = await request<unknown>(
        path(userId),
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      return oneUser(saved, userId);
    },
  };
}
