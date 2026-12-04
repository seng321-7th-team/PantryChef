import type { Transaction } from 'kysely';
import type { Database } from '../database/database.types';

/*
 * What order creation (S3-16, POST /orders) needs from other modules, as narrow ports (ADR-002:
 * other modules' tables are read only through their services). Each port copies the method name,
 * parameters and result of the real service in an open pull request, so that stage 2 binds it
 * with one line once that pull request is merged:
 *
 *   { provide: MENU_ITEMS_FOR_ORDER, useExisting: CatalogService }
 *
 * The result types are declared here with the same fields; stage 2 switches to the real types.
 * No production adapter and no binding exist yet (S3-16 decision K10).
 *
 * Shared rules of every port:
 * - It runs in the caller's transaction `tx` and never commits or rolls back.
 * - IDs are compared in lower case; repeated IDs count once. The map is keyed by the stored id,
 *   in lower case.
 * - An id that does not exist is missing from the map. What that means is the caller's decision.
 */

/** #175 (S3-37A) `8ca0a1b`: `LockedMenuItem`, backend/src/catalog/menu-items/menu-item.types.ts. */
export interface LockedMenuItem {
  active: boolean;
  name: string;
  /** `numeric(12,2)` as PostgreSQL returns it, for an exact order total. */
  price: string;
}

/** #161 (S3-37B) `95ebd63`: `OrderRecipe`, backend/src/catalog/recipes/recipe.types.ts. */
export interface OrderRecipe {
  version: number;
  /** In ascending ingredient id order. `quantity` is the exact `numeric` value as text. */
  lines: Array<{ ingredientId: string; quantity: string }>;
}

/** #162 (S3-37B) `40c9c63`: `StockRow`, backend/src/inventory/inventory.types.ts. Exact `numeric` strings. */
export interface StockRow {
  ingredientId: string;
  onHand: string;
  reserved: string;
  available: string;
}

/** #170 (S3-37A) `e1d2c7d`: `IngredientForOrder`, backend/src/catalog/ingredients/ingredient.types.ts. */
export interface IngredientForOrder {
  name: string;
  /** `string` in #170, not the `Unit` union; the caller narrows it. */
  unit: string;
  active: boolean;
}

/**
 * `CatalogService.lockMenuItemsForOrder` (#175, `8ca0a1b`): locks the menu items `FOR SHARE` in
 * ascending id order, so archiving and `replaceRecipe` wait for the order to commit. Lock order is
 * `menu_items` before `inventory`. Whether an archived item may be ordered is the caller's
 * decision (`active`).
 *
 * Note: `8ca0a1b` still throws `404 RESOURCE_NOT_FOUND` for an unknown id. A change was requested
 * (issuecomment-7403402192) so that unknown ids are left out of the map, as this port assumes;
 * the order flow answers them with `422 MENU_ITEM_UNAVAILABLE` (S3-16 decision K1, contract 0.4.0).
 */
export interface MenuItemsForOrder {
  lockMenuItemsForOrder(tx: Transaction<Database>, menuItemIds: readonly string[]): Promise<Map<string, LockedMenuItem>>;
}

/**
 * `RecipesService.getCurrentRecipesForOrder` (#161, `95ebd63`): the current recipe version and its
 * lines. Takes no lock; the `FOR SHARE` lock on `menu_items` keeps the version from changing. A
 * menu item without a current recipe is missing from the map.
 */
export interface CurrentRecipesForOrder {
  getCurrentRecipesForOrder(tx: Transaction<Database>, menuItemIds: readonly string[]): Promise<Map<string, OrderRecipe>>;
}

/**
 * `InventoryService.lockStockRows` (#162, `40c9c63`): locks the `inventory` rows `FOR UPDATE` in
 * ascending ingredient id order (ADR-004). An ingredient without a stock row is missing from the map.
 */
export interface StockRowsForOrder {
  lockStockRows(tx: Transaction<Database>, ingredientIds: readonly string[]): Promise<Map<string, StockRow>>;
}

/**
 * `IngredientsService.getIngredientsForOrder` (#170, `e1d2c7d`): name, unit and `active`, read
 * without a row lock (S3-16 decision K4: an order that races with a deactivation counts as created
 * before it). Inactive ingredients are included; the caller decides.
 */
export interface IngredientsForOrder {
  getIngredientsForOrder(tx: Transaction<Database>, ingredientIds: readonly string[]): Promise<Map<string, IngredientForOrder>>;
}

/** Injection tokens of the ports. */
export const MENU_ITEMS_FOR_ORDER = Symbol('MENU_ITEMS_FOR_ORDER');
export const CURRENT_RECIPES_FOR_ORDER = Symbol('CURRENT_RECIPES_FOR_ORDER');
export const STOCK_ROWS_FOR_ORDER = Symbol('STOCK_ROWS_FOR_ORDER');
export const INGREDIENTS_FOR_ORDER = Symbol('INGREDIENTS_FOR_ORDER');
