import { HttpStatus, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import type { Database } from '../database/database.types';
import type { LockedMenuItem } from './menu-items/menu-item.types';

/**
 * What the catalog offers other modules (#140). Catalog tables are only read and written here, so
 * orders use this instead of selecting `menu_items` themselves (ADR-002).
 */
@Injectable()
export class CatalogService {
  /**
   * For `POST /orders` (S3-16): locks the ordered menu items `FOR SHARE` in ascending id order, in
   * the caller's transaction, and returns them by id (lower case). Archiving a menu item locks its
   * row `FOR UPDATE`, so it waits for the order to commit, and the other way round. Lock order is
   * `menu_items` before `inventory` (#140). Repeated ids count once; an empty list locks nothing.
   * An unknown id is `404 RESOURCE_NOT_FOUND`; whether an archived item can be ordered is the
   * caller's decision (`active`).
   */
  async lockMenuItemsForOrder(
    tx: Transaction<Database>,
    menuItemIds: readonly string[],
  ): Promise<Map<string, LockedMenuItem>> {
    const ids = [...new Set(menuItemIds.map((id) => id.toLowerCase()))].sort();
    if (ids.length === 0) {
      return new Map();
    }

    const rows = await tx
      .selectFrom('menu_items')
      .select(['id', 'name', 'price', 'active'])
      .where('id', 'in', ids)
      .orderBy('id')
      .forShare()
      .execute();

    const locked = new Map(rows.map((row): [string, LockedMenuItem] => [row.id, { active: row.active, name: row.name, price: row.price }]));
    const missing = ids.filter((id) => !locked.has(id));
    if (missing.length > 0) {
      throw new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
        detail: `Menu item ${missing.join(', ')} was not found.`,
      });
    }
    return locked;
  }
}
