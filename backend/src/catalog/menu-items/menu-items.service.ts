import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { pageOf, pageOffset } from '../../common/pagination/page';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import { RecipesService } from '../recipes/recipes.service';
import { toMenuItem } from './menu-item.mapper';
import type { MenuItem, MenuItemCreateInput, MenuItemListRequest, MenuItemPage } from './menu-item.types';
import { isPrice, PRICE_MESSAGE } from './price';

/** PostgreSQL `numeric_value_out_of_range`. */
const NUMERIC_OUT_OF_RANGE = '22003';

/** What this service uses from RecipesService (S3-37B, #119). */
type Recipes = Pick<RecipesService, 'createFirstVersion' | 'getAvailablePortions'>;

/**
 * Menu items of the catalog (S3-37A, #140): creation with recipe version 1, lookup and listing.
 * Recipes and `availablePortions` come from RecipesService; this service doesn't compute them.
 * Names are trimmed as decided in #135 and don't have to be unique.
 */
@Injectable()
export class MenuItemsService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(RecipesService) private readonly recipes: Recipes,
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
