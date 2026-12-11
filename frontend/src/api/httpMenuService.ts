import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import type { ListMenuItemsQuery, MenuItemPage, MenuService } from './menuService';
import type { RequestOptions } from './ordersService';
import type { MenuItem, MenuItemCreate, MenuItemUpdate } from './types';

/** The same options as the other HTTP services, so the token and session handling are shared. */
export type HttpMenuServiceOptions = HttpClientOptions;

/** The fields of `MenuItem` that the screens use. */
export function isMenuItem(value: unknown): value is MenuItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    (item.description === undefined || typeof item.description === 'string') &&
    typeof item.price === 'number' &&
    typeof item.active === 'boolean' &&
    typeof item.availablePortions === 'number'
  );
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/**
 * `GET`, `POST /menu-items`, `PUT` and `DELETE /menu-items/{menuItemId}` through the shared client,
 * so a session passes the same token, request identity and 401 handling as for the other services.
 * None of the writes takes an Idempotency-Key in the contract.
 *
 * A `201` or `200` whose body isn't a menu item is an `UnexpectedResponseError` with that status,
 * which the screens report as "may have been saved" (see `isUncertainOutcome`).
 */
export function createHttpMenuService(options: HttpMenuServiceOptions): MenuService {
  const { request } = createHttpClient(options);
  const itemPath = (menuItemId: string) => `/menu-items/${encodeURIComponent(menuItemId)}`;

  return {
    listMenuItems(query: ListMenuItemsQuery, requestOptions?: RequestOptions) {
      const params = new URLSearchParams();
      if (query.page !== undefined) params.set('page', String(query.page));
      if (query.size !== undefined) params.set('size', String(query.size));
      if (query.active !== undefined) params.set('active', String(query.active));
      if (query.search !== undefined) params.set('search', query.search);
      const search = params.toString();
      return request<MenuItemPage>(`/menu-items${search ? `?${search}` : ''}`, { method: 'GET' }, requestOptions?.signal);
    },

    /** The body has only the fields of `MenuItemCreate`; a description that is left out isn't sent. */
    async createMenuItem(input: MenuItemCreate, requestOptions?: RequestOptions) {
      const body: MenuItemCreate = {
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
        price: input.price,
        ...(input.active !== undefined ? { active: input.active } : {}),
        recipe: { lines: input.recipe.lines.map((line) => ({ ingredientId: line.ingredientId, quantity: line.quantity })) },
      };
      const created = await request<unknown>(
        '/menu-items',
        { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      if (!isMenuItem(created)) throw new UnexpectedResponseError(201, 'Expected the created menu item');
      return created;
    },

    /** The body has only the fields of `MenuItemUpdate`; a `200` counts only with a menu item. */
    async updateMenuItem(menuItemId: string, input: MenuItemUpdate, requestOptions?: RequestOptions) {
      const body: MenuItemUpdate = {
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
        price: input.price,
        active: input.active,
      };
      const updated = await request<unknown>(
        itemPath(menuItemId),
        { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      if (!isMenuItem(updated)) throw new UnexpectedResponseError(200, 'Expected the updated menu item');
      return updated;
    },

    /**
     * `DELETE` answers `204` without a body. The shared client expects JSON, so it reports the `204`
     * as an `UnexpectedResponseError` with status 204, which counts as success here. Any other 2xx
     * answer is not what the contract defines and stays an unclear answer.
     */
    async archiveMenuItem(menuItemId: string, requestOptions?: RequestOptions) {
      try {
        await request<unknown>(itemPath(menuItemId), { method: 'DELETE' }, requestOptions?.signal, () => 'Expected 204 without a body');
      } catch (error) {
        if (error instanceof UnexpectedResponseError && error.status === 204) return;
        throw error;
      }
      // Not reached for a 2xx: `checkBody` turns every JSON body into an error above.
      throw new UnexpectedResponseError(200, 'Expected 204 without a body');
    },
  };
}
