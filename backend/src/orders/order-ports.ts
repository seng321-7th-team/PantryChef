import type { Transaction } from 'kysely';
import type { IngredientForOrder } from '../catalog/ingredients/ingredient.types';
import type { OrderRecipe } from '../catalog/recipes/recipe.types';
import type { Database } from '../database/database.types';
import type { StockRow } from '../inventory/inventory.types';

/*
 * What order creation (S3-16, POST /orders) needs from other modules, as narrow ports (ADR-002:
 * other modules' tables are read only through their services). Each port copies the method name,
 * parameters and result of the real service, so that a module binds it with one line:
 *
 *   { provide: STOCK_ROWS_FOR_ORDER, useExisting: InventoryService }
 *
 * The recipe (#161), stock row (#162) and ingredient (#170) services are merged, and the ports use
 * their real result types. Only the menu item port still waits for its pull request (#175), which
 * binds it with one line once that pull request is merged; `LockedMenuItem` is therefore declared
 * here, with the fields of #175. No production adapter exists (S3-16 decision K10). Where each
 * port is bound is in order-creation.module.ts.
 *
 * Shared rules of every port:
 * - It runs in the caller's transaction `tx` and never commits or rolls back.
 * - IDs are compared in lower case; repeated IDs count once. The map is keyed by the stored id,
 *   in lower case.
 * - An id that does not exist is missing from the map. What that means is the caller's decision.
 */

/**
 * #175 (S3-37A) `6a6e678`, unchanged at head `265ea51`: `LockedMenuItem`,
 * backend/src/catalog/menu-items/menu-item.types.ts.
 */
export interface LockedMenuItem {
  active: boolean;
  name: string;
  /** `numeric(12,2)` as PostgreSQL returns it, for an exact order total. */
  price: string;
}

/**
 * `CatalogService.lockMenuItemsForOrder` (#175, `6a6e678`; same signature at head `265ea51`): locks
 * the menu items `FOR SHARE` in ascending id order, so archiving and `replaceRecipe` wait for the
 * order to commit. Lock order is `menu_items` before `inventory`. Whether an archived item may be
 * ordered is the caller's decision (`active`).
 *
 * Since `6a6e678` an unknown id is missing from the map; the order flow answers it with
 * `422 MENU_ITEM_UNAVAILABLE` (S3-16 decision K1, contract 0.4.0).
 */
export interface MenuItemsForOrder {
  lockMenuItemsForOrder(tx: Transaction<Database>, menuItemIds: readonly string[]): Promise<Map<string, LockedMenuItem>>;
}

/**
 * `RecipesService.getCurrentRecipesForOrder` (#161, merged as `c2a98e9`): the current recipe
 * version and its lines, `quantity` as exact `numeric` text. Takes no lock; the `FOR SHARE` lock
 * on `menu_items` keeps the version from changing. A menu item without a current recipe is
 * missing from the map.
 */
export interface CurrentRecipesForOrder {
  getCurrentRecipesForOrder(tx: Transaction<Database>, menuItemIds: readonly string[]): Promise<Map<string, OrderRecipe>>;
}

/**
 * `InventoryService.lockStockRows` (#162, merged as `cba3bd0`): locks the `inventory` rows
 * `FOR UPDATE` in ascending ingredient id order (ADR-004). An ingredient without a stock row is
 * missing from the map.
 */
export interface StockRowsForOrder {
  lockStockRows(tx: Transaction<Database>, ingredientIds: readonly string[]): Promise<Map<string, StockRow>>;
}

/**
 * `IngredientsService.getIngredientsForOrder` (#170, merged as `511b30e`): name, unit and
 * `active`, read without a row lock (S3-16 decision K4: an order that races with a deactivation
 * counts as created before it). Inactive ingredients are included; the caller decides. `unit` is
 * a `string` in #170; the caller checks that it is a known `Unit`.
 */
export interface IngredientsForOrder {
  getIngredientsForOrder(tx: Transaction<Database>, ingredientIds: readonly string[]): Promise<Map<string, IngredientForOrder>>;
}

/** Injection tokens of the ports. */
export const MENU_ITEMS_FOR_ORDER = Symbol('MENU_ITEMS_FOR_ORDER');
export const CURRENT_RECIPES_FOR_ORDER = Symbol('CURRENT_RECIPES_FOR_ORDER');
export const STOCK_ROWS_FOR_ORDER = Symbol('STOCK_ROWS_FOR_ORDER');
export const INGREDIENTS_FOR_ORDER = Symbol('INGREDIENTS_FOR_ORDER');
