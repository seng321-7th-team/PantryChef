import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { pageOf, pageOffset } from '../../common/pagination/page';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { runInTransaction } from '../../database/transaction';
import { OrderLookup } from '../../orders/order-lookup.module';
import { RecipesService } from '../recipes/recipes.service';
import { toMenuItem } from './menu-item.mapper';
import type { MenuItem, MenuItemCreateInput, MenuItemListRequest, MenuItemPage, MenuItemUpdateInput } from './menu-item.types';
import { isPrice, PRICE_MESSAGE } from './price';

/** PostgreSQL `numeric_value_out_of_range`. */
const NUMERIC_OUT_OF_RANGE = '22003';

/** What this service uses from RecipesService (S3-37B, #119). */
type Recipes = Pick<RecipesService, 'createFirstVersion' | 'getAvailablePortions'>;

/** What this service asks the orders module (S3-16 decision K9): only the open-order check. */
type OpenOrders = Pick<OrderLookup, 'hasOpenOrdersForMenuItem'>;

/**
 * Menu items of the catalog (S3-37A, #140): creation with recipe version 1, lookup, listing,
 * update and archiving. Recipes and `availablePortions` come from RecipesService; this service
 * doesn't compute them, and the recipe changes only through `PUT /recipes/{menuItemId}`. Names
 * are trimmed as decided in #135 and don't have to be unique.
 *
 * Archiving (`DELETE`, or `PUT` with `active: false`) follows the shared locking protocol of
 * #140: the `menu_items` row is locked `FOR UPDATE` first, then OrderLookup checks for
 * `PENDING` or `PREPARING` orders in the same transaction. Order creation holds its menu items
 * `FOR SHARE` until it commits (`CatalogService.lockMenuItemsForOrder`), so an order that is
 * being created is either committed and seen by the check, or waits and then finds the item
 * archived.
 */
@Injectable()
export class MenuItemsService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(RecipesService) private readonly recipes: Recipes,
    @Inject(OrderLookup) private readonly orderLookup: OpenOrders,
  ) {}

  /**
   * `POST /menu-items`: inserts the menu item and its recipe version 1 in one transaction, and
   * reads `availablePortions` in that transaction for the `201` body. If any step fails (for
   * example `422 INGREDIENT_INACTIVE` from the recipe), nothing is created.
   */
  async createMenuItem(input: MenuItemCreateInput, actorId: string): Promise<MenuItem> {
    // Re-checked for callers that skip CreateMenuItemDto. `numeric(12,2)` would round extra
    // decimals without an error, and accepts NaN and Infinity, so the database can't be relied on.
    const name = input.name.trim();
    if (name === '') {
      throw validationFailed('name', 'name must not be blank');
    }
    if (!isPrice(input.price)) {
      throw validationFailed('price', PRICE_MESSAGE);
    }

    return this.database.db.transaction().execute(async (tx) => {
      let row;
      try {
        row = await tx
          .insertInto('menu_items')
          .values({ name, description: input.description ?? null, price: input.price, active: input.active ?? true })
          .returningAll()
          .executeTakeFirstOrThrow();
      } catch (error) {
        // price is the only numeric column of this insert, so an out-of-range error here is the price.
        throw isNumericOutOfRange(error)
          ? validationFailed('price', 'price is too large to be stored (numeric(12,2))')
          : error;
      }
      await this.recipes.createFirstVersion(tx, row.id, input.recipe, actorId);
      const portions = await this.recipes.getAvailablePortions([row.id], tx);
      return toMenuItem(row, portionsOf(portions, row.id));
    });
  }

  /**
   * `PUT /menu-items/{menuItemId}`: replaces name, price and `active` (and the description when
   * it is given) and answers the item with `availablePortions`. `active: false` archives it with
   * the same rule as `archiveMenuItem`: `409 RESOURCE_IN_USE` while it is in a `PENDING` or
   * `PREPARING` order, and then nothing is changed. `active: true` restores an archived item.
   */
  async updateMenuItem(menuItemId: string, input: MenuItemUpdateInput): Promise<MenuItem> {
    // Re-checked for callers that skip UpdateMenuItemDto, as in createMenuItem.
    const name = input.name.trim();
    if (name === '') {
      throw validationFailed('name', 'name must not be blank');
    }
    if (!isPrice(input.price)) {
      throw validationFailed('price', PRICE_MESSAGE);
    }

    return runInTransaction(this.database.db, async (tx) => {
      await this.lockForChange(tx, menuItemId, !input.active);
      let row;
      try {
        row = await tx
          .updateTable('menu_items')
          .set({
            name,
            price: input.price,
            active: input.active,
            ...(input.description !== undefined ? { description: input.description } : {}),
            updated_at: sql<Date>`now()`,
          })
          .where('id', '=', menuItemId)
          .returningAll()
          .executeTakeFirstOrThrow();
      } catch (error) {
        throw isNumericOutOfRange(error)
          ? validationFailed('price', 'price is too large to be stored (numeric(12,2))')
          : error;
      }
      const portions = await this.recipes.getAvailablePortions([row.id], tx);
      return toMenuItem(row, portionsOf(portions, row.id));
    });
  }

  /**
   * `DELETE /menu-items/{menuItemId}`: archives the item (`active` becomes `false`); the row stays,
   * so historical orders keep their references. `409 RESOURCE_IN_USE` while it is in a `PENDING`
   * or `PREPARING` order. An item that is already archived is left as it is.
   */
  async archiveMenuItem(menuItemId: string): Promise<void> {
    await runInTransaction(this.database.db, async (tx) => {
      const current = await this.lockForChange(tx, menuItemId, true);
      if (!current.active) {
        return;
      }
      await tx
        .updateTable('menu_items')
        .set({ active: false, updated_at: sql<Date>`now()` })
        .where('id', '=', menuItemId)
        .execute();
    });
  }

  /**
   * Locks the menu item row `FOR UPDATE` (`404` if there is none) and, when it is being archived,
   * checks for open orders after the lock (`409 RESOURCE_IN_USE`). Not
   * `CatalogService.lockMenuItemsForOrder`: that is the order side of the protocol (`FOR SHARE`).
   */
  private async lockForChange(
    tx: Transaction<Database>,
    menuItemId: string,
    archiving: boolean,
  ): Promise<{ active: boolean }> {
    const current = await tx
      .selectFrom('menu_items')
      .select(['active'])
      .where('id', '=', menuItemId)
      .forUpdate()
      .executeTakeFirst();
    if (current === undefined) {
      throw menuItemNotFound(menuItemId);
    }
    if (archiving && (await this.orderLookup.hasOpenOrdersForMenuItem(tx, menuItemId))) {
      throw new ProblemException(HttpStatus.CONFLICT, ErrorCode.RESOURCE_IN_USE, 'Resource in use', {
        detail: 'The menu item is in a PENDING or PREPARING order, so it cannot be archived now.',
      });
    }
    return current;
  }

  /** `GET /menu-items/{menuItemId}`. */
  async getMenuItem(menuItemId: string): Promise<MenuItem> {
    const row = await this.database.db.selectFrom('menu_items').selectAll().where('id', '=', menuItemId).executeTakeFirst();
    if (row === undefined) {
      throw menuItemNotFound(menuItemId);
    }
    const portions = await this.recipes.getAvailablePortions([row.id]);
    return toMenuItem(row, portionsOf(portions, row.id));
  }

  /** `GET /menu-items`: ordered by name without case; archived items are included unless `active` is set. */
  async listMenuItems(request: MenuItemListRequest): Promise<MenuItemPage> {
    let query = this.database.db.selectFrom('menu_items');
    if (request.search !== undefined && request.search !== '') {
      query = query.where('name', 'ilike', `%${escapeLike(request.search)}%`);
    }
    if (request.active !== undefined) {
      query = query.where('active', '=', request.active);
    }

    const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
    const rows = await query
      .selectAll()
      // lower() so the order ignores letter case under any database collation
      .orderBy(sql`lower(name)`)
      .orderBy('name')
      .orderBy('id')
      .limit(request.size)
      .offset(pageOffset(request))
      .execute();
    const portions = rows.length > 0 ? await this.recipes.getAvailablePortions(rows.map((row) => row.id)) : new Map<string, number>();
    return pageOf(
      rows.map((row) => toMenuItem(row, portionsOf(portions, row.id))),
      request,
      Number(count.total),
    );
  }
}

/** `%`, `_` and `\` in a search term match themselves, not as LIKE wildcards. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** getAvailablePortions answers every requested ID (lower case) or throws, so a gap is a bug. */
function portionsOf(portions: ReadonlyMap<string, number>, menuItemId: string): number {
  const value = portions.get(menuItemId.toLowerCase());
  if (value === undefined) {
    throw new Error(`No availablePortions for menu item ${menuItemId}`);
  }
  return value;
}

function isNumericOutOfRange(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === NUMERIC_OUT_OF_RANGE;
}

function menuItemNotFound(menuItemId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `Menu item ${menuItemId} was not found.`,
  });
}

function validationFailed(field: string, message: string): ProblemException {
  return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.VALIDATION_FAILED, 'Validation failed', {
    detail: 'One or more fields are invalid.',
    errors: [{ field, message }],
  });
}
