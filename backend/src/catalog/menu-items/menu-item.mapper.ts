import type { Selectable } from 'kysely';
import type { MenuItemsTable } from '../../database/database.types';
import type { MenuItem } from './menu-item.types';

export type MenuItemRow = Selectable<MenuItemsTable>;

/**
 * `menu_items` row plus its available portions → `MenuItem` (camelCase, `numeric` as a number,
 * ISO timestamps). A missing description is left out, since the contract field isn't nullable.
 */
export function toMenuItem(row: MenuItemRow, availablePortions: number): MenuItem {
  return {
    id: row.id,
    name: row.name,
    ...(row.description !== null && { description: row.description }),
    price: Number(row.price),
    active: row.active,
    availablePortions,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
