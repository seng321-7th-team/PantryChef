import type { Page, PageRequest } from '../../common/pagination/page';
import type { RecipeInput } from '../recipes/recipe.types';

/** `MenuItem` in api/openapi.yaml. */
export interface MenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  active: boolean;
  /** Portions that can be ordered now (RecipesService.getAvailablePortions). */
  availablePortions: number;
  createdAt: string;
  updatedAt: string;
}

/** `MenuItemPage` in api/openapi.yaml. */
export type MenuItemPage = Page<MenuItem>;

/** Input of `MenuItemsService.createMenuItem()`; `CreateMenuItemDto` after validation. */
export interface MenuItemCreateInput {
  name: string;
  description?: string;
  /** Price in TRY, at most two decimals. */
  price: number;
  /** Defaults to `true`. */
  active?: boolean;
  recipe: RecipeInput;
}

/** Input of `MenuItemsService.updateMenuItem()`; `UpdateMenuItemDto` after validation. */
export interface MenuItemUpdateInput {
  name: string;
  /** Replaces the description when given; left out, the description stays as it is. */
  description?: string;
  /** Price in TRY, at most two decimals. */
  price: number;
  /** `false` archives the menu item (same rule as `archiveMenuItem`); `true` restores it. */
  active: boolean;
}

/** Query of `GET /menu-items` after validation (`page` from 1, `size` 1–100). */
export interface MenuItemListRequest extends PageRequest {
  /** Case-insensitive part of the name. Empty means no filter. */
  search?: string;
  /** Only menu items with this `active` flag. */
  active?: boolean;
}

/** One menu item locked for an order (`CatalogService.lockMenuItemsForOrder`, #140). */
export interface LockedMenuItem {
  active: boolean;
  name: string;
  /** `numeric(12,2)` as PostgreSQL returns it, for an exact order total. */
  price: string;
}
