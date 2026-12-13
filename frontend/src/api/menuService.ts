import { UnexpectedResponseError } from './errors';
import type { RequestOptions } from './ordersService';
import type { MenuItem, MenuItemCreate, MenuItemUpdate, PageMeta } from './types';

// GET /menu-items (listMenuItems). Compared with api/openapi.yaml on develop (b940b91) and with
// #158 (0.3.0, e8238f7): `MenuItem` and `PageMeta` in types.ts match both. The contract defines
// no sort order, so callers keep the order the server returns.

/** Query of `GET /menu-items`: the shared `Page`, `Size` and `Search` parameters and the `active` filter. */
export interface ListMenuItemsQuery {
  /** From 1; default 1. */
  page?: number;
  /** 1–100; default 20. */
  size?: number;
  /** Only items with this `active` flag. Left out, archived items are included. */
  active?: boolean;
  /** Case-insensitive match on the name, at most 100 characters. */
  search?: string;
}

/** `MenuItemPage`. */
export interface MenuItemPage {
  items: MenuItem[];
  page: PageMeta;
}

/**
 * Menu items API. Implementations: HTTP adapter and in-memory mock. The mock has only the list, so a
 * screen offers New menu item, Edit details, Archive and Restore only when the service has the
 * optional operations, and mock mode keeps them disabled.
 */
export interface MenuService {
  listMenuItems(query: ListMenuItemsQuery, options?: RequestOptions): Promise<MenuItemPage>;
  /** `POST /menu-items` (`201` with the item). No Idempotency-Key in the contract: a repeat may create a second item. */
  createMenuItem?(input: MenuItemCreate, options?: RequestOptions): Promise<MenuItem>;
  /** `PUT /menu-items/{menuItemId}` (`200` with the item). No Idempotency-Key in the contract. */
  updateMenuItem?(menuItemId: string, input: MenuItemUpdate, options?: RequestOptions): Promise<MenuItem>;
  /** `DELETE /menu-items/{menuItemId}`: archives the item (`204`, no body). */
  archiveMenuItem?(menuItemId: string, options?: RequestOptions): Promise<void>;
}

/** `Size` maximum in the contract: the waiter menu is read in pages of this size. */
export const MENU_PAGE_SIZE = 100;

/**
 * Every menu item, archived ones included, for the manager's Recipes screen: all pages of
 * `GET /menu-items` without the `active` filter. Unlike `loadWaiterMenu` it only looks items up by
 * id, so it doesn't restart when the list changes while it loads.
 */
export async function loadAllMenuItems(service: MenuService, options?: RequestOptions): Promise<MenuItem[]> {
  const items: MenuItem[] = [];
  for (let number = 1; ; number += 1) {
    const result = await service.listMenuItems({ page: number, size: MENU_PAGE_SIZE }, options);
    if (!Array.isArray(result?.items) || typeof result.page?.totalPages !== 'number') {
      throw new UnexpectedResponseError(200, `Menu page ${number} has no items or page information`);
    }
    items.push(...result.items);
    if (number >= result.page.totalPages) return items;
  }
}

/**
 * The menu could not be read consistently: it changed while the pages were loading (or the server
 * answered pages that don't fit together), also after one fresh start. No menu is returned.
 */
export class MenuChangedError extends Error {
  constructor() {
    super('The menu changed while it was loading. Try again.');
    this.name = 'MenuChangedError';
  }
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/**
 * Checks one answer against the request and `PageMeta` (minimum values from the contract) and
 * returns its metadata. The contract defines the fields but not how they relate; the checks follow
 * the convention of the backend in #175: the requested `number` and `size` are echoed and
 * `totalPages = ceil(totalItems / size)`, so an empty menu is `totalItems: 0, totalPages: 0`.
 */
function checkedMeta(result: MenuItemPage, number: number): PageMeta {
  const meta = (result as Partial<MenuItemPage> | null)?.page;
  const valid =
    Array.isArray(result?.items) &&
    meta !== undefined &&
    meta.number === number &&
    meta.size === MENU_PAGE_SIZE &&
    isCount(meta.totalItems) &&
    isCount(meta.totalPages) &&
    meta.totalPages === Math.ceil(meta.totalItems / MENU_PAGE_SIZE) &&
    result.items.length <= MENU_PAGE_SIZE;
  if (!valid) throw new UnexpectedResponseError(200, `Menu page ${number} does not match the request or its page information`);
  return meta;
}

/** Items the page must hold if the collection did not change: full pages, then the rest. */
function expectedCount(meta: PageMeta, number: number): number {
  return Math.max(0, Math.min(MENU_PAGE_SIZE, meta.totalItems - (number - 1) * MENU_PAGE_SIZE));
}

/** One pass over all pages; `null` when the answers show that the menu changed meanwhile. */
async function readAllPages(service: MenuService, options: RequestOptions | undefined): Promise<MenuItem[] | null> {
  const items: MenuItem[] = [];
  const seen = new Set<string>();
  let first: PageMeta | undefined;
  for (let number = 1; ; number += 1) {
    const result = await service.listMenuItems({ page: number, size: MENU_PAGE_SIZE, active: true }, options);
    const meta = checkedMeta(result, number);
    first ??= meta;
    // A different total, a short or empty page before the last one, or an item seen on an
    // earlier page: items moved between the offset pages, so one of them may be missing.
    if (meta.totalItems !== first.totalItems || result.items.length !== expectedCount(meta, number)) return null;
    for (const item of result.items) {
      if (seen.has(item.id)) return null;
      seen.add(item.id);
      if (item.active) items.push(item);
    }
    // The traversal ends at the first page's validated total; a change restarts it above.
    if (number >= first.totalPages) return items;
  }
}

/**
 * The menu a waiter can order from: every page of `GET /menu-items?active=true`, in the order
 * the server returns (the contract defines none).
 *
 * - Active items with `availablePortions: 0` stay (the screen shows them as out of stock); an
 *   inactive item that the server returns anyway is left out.
 * - Each page must match the request and its page information, otherwise `UnexpectedResponseError`.
 * - If the pages show that the menu changed while loading (another total, a short or empty page
 *   before the last, an item on two pages), the load starts once more from page 1. If the second
 *   pass changes again, `MenuChangedError` is thrown; a partial menu is never returned.
 * - Errors of a request (network, Problem Details, abort) are thrown as they come. No sample data.
 *
 * Limit: offset pages without a documented stable sort or snapshot. The checks reject the
 * inconsistencies they can detect, but cannot guarantee a complete menu while it changes: a change
 * that keeps the total and the page sizes (one dish archived and another added during the load)
 * can move an item across a page boundary unnoticed, in this load or in a later one.
 */
export async function loadWaiterMenu(service: MenuService, options?: RequestOptions): Promise<MenuItem[]> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const items = await readAllPages(service, options);
    if (items !== null) return items;
  }
  throw new MenuChangedError();
}
