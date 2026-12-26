import { HttpStatus, Injectable } from '@nestjs/common';
import { sql, type Kysely, type Transaction } from 'kysely';
import { AuditService } from '../../audit/audit.service';
import { pageOf, pageOffset, type PageRequest } from '../../common/pagination/page';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { readSnapshot } from '../../database/snapshot';
import { repeatedIngredientLines, repeatedIngredientMessage } from './recipe-input.dto';
import type { OrderRecipe, Recipe, RecipeInput, RecipeLine, RecipePage } from './recipe.types';

interface RecipeKey {
  menuItemId: string;
  version: number;
}

/**
 * Versioned recipes (S3-37B, ADR-007). Every change inserts a new version and leaves the old
 * ones untouched, so existing orders keep the `recipeVersion` they were accepted with.
 *
 * Methods that take a `tx` run inside the caller's transaction and never commit or roll back;
 * a thrown ProblemException rolls the caller's whole operation back.
 *
 * IDs may come in any letter case; results always carry them in lower case, as PostgreSQL
 * returns them.
 *
 * Lock order (ADR-004, #140): `menu_items` first, then `ingredients` (FOR SHARE, ascending id),
 * so a recipe change and an ingredient deactivation cannot interleave.
 */
@Injectable()
export class RecipesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Saves version 1 as the current recipe of a menu item that the caller has just inserted in
   * `tx` (`POST /menu-items`, S3-37A). No audit entry: creating a menu item is not audited.
   */
  async createFirstVersion(
    tx: Transaction<Database>,
    menuItemId: string,
    input: RecipeInput,
    actorId: string,
  ): Promise<Recipe> {
    assertValidLines(input);
    await this.lockActiveIngredients(tx, input);
    await this.insertVersion(tx, { menuItemId, version: 1 }, input, actorId);
    return this.loadOne(tx, { menuItemId, version: 1 });
  }

  /**
   * `PUT /recipes/{menuItemId}`: publishes a new current version with all new lines and writes a
   * `RECIPE_UPDATED` audit entry, in one transaction.
   *
   * Lines that equal the current version change nothing: no version, no audit entry, and the
   * current version is returned, even if one of its ingredients is inactive by now. So a retry of
   * the same request never publishes a second version (contract 0.5.0).
   */
  async replaceRecipe(menuItemId: string, input: RecipeInput, actorId: string): Promise<Recipe> {
    assertValidLines(input);
    return this.database.db.transaction().execute(async (tx) => {
      const menuItem = await tx
        .selectFrom('menu_items')
        .select('id')
        .where('id', '=', menuItemId)
        .forUpdate()
        .executeTakeFirst();
      if (menuItem === undefined) {
        throw menuItemNotFound(menuItemId);
      }
      // Checked under the menu item lock, so two equal requests cannot both publish.
      const unchanged = await this.findCurrentVersionWithLines(tx, menuItemId, input);
      if (unchanged !== undefined) {
        return this.loadOne(tx, { menuItemId, version: unchanged });
      }
      await this.lockActiveIngredients(tx, input);

      const latest = await tx
        .selectFrom('recipes')
        .select((eb) => eb.fn.max('version').as('version'))
        .where('menu_item_id', '=', menuItemId)
        .executeTakeFirst();
      const previousVersion = latest?.version ?? null;
      const version = (previousVersion ?? 0) + 1;

      // The old version stops being current before the new one is inserted (uq_recipes_one_current).
      await tx
        .updateTable('recipes')
        .set({ is_current: false })
        .where('menu_item_id', '=', menuItemId)
        .where('is_current', '=', true)
        .execute();
      await this.insertVersion(tx, { menuItemId, version }, input, actorId);
      await this.audit.record(tx, {
        action: 'RECIPE_UPDATED',
        entityType: 'MENU_ITEM',
        entityId: menuItemId,
        actorId,
        details: { previousVersion, version },
      });
      return this.loadOne(tx, { menuItemId, version });
    });
  }

  /** `GET /recipes/{menuItemId}`: the current version. */
  async getCurrentRecipe(menuItemId: string): Promise<Recipe> {
    return readSnapshot(this.database.db, async (tx) => {
      const keys = await tx
        .selectFrom('recipes')
        .select(['menu_item_id', 'version'])
        .where('menu_item_id', '=', menuItemId)
        .where('is_current', '=', true)
        .execute();
      if (keys.length === 0) {
        throw menuItemNotFound(menuItemId);
      }
      return this.loadOne(tx, toKey(keys[0]));
    });
  }

  /** `GET /recipes`: current versions ordered by menu item name, optionally only those that use `ingredientId`. */
  async listCurrentRecipes(request: PageRequest & { ingredientId?: string }): Promise<RecipePage> {
    return readSnapshot(this.database.db, async (tx) => {
      let query = tx
        .selectFrom('recipes as r')
        .innerJoin('menu_items as m', 'm.id', 'r.menu_item_id')
        .where('r.is_current', '=', true);
      if (request.ingredientId !== undefined) {
        const ingredientId = request.ingredientId;
        query = query.where((eb) =>
          eb.exists(
            eb
              .selectFrom('recipe_lines as rl')
              .select('rl.ingredient_id')
              .whereRef('rl.menu_item_id', '=', 'r.menu_item_id')
              .whereRef('rl.recipe_version', '=', 'r.version')
              .where('rl.ingredient_id', '=', ingredientId),
          ),
        );
      }

      const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
      const keys = await query
        .select(['r.menu_item_id', 'r.version'])
        // lower() so the order ignores letter case under any database collation
        .orderBy(sql`lower(m.name)`)
        .orderBy('m.name')
        .orderBy('r.menu_item_id')
        .limit(request.size)
        .offset(pageOffset(request))
        .execute();
      return pageOf(await this.load(tx, keys.map(toKey)), request, Number(count.total));
    });
  }

  /** `GET /recipes/{menuItemId}/versions`: every version, newest first. */
  async listRecipeVersions(menuItemId: string, request: PageRequest): Promise<RecipePage> {
    return readSnapshot(this.database.db, async (tx) => {
      const menuItem = await tx.selectFrom('menu_items').select('id').where('id', '=', menuItemId).executeTakeFirst();
      if (menuItem === undefined) {
        throw menuItemNotFound(menuItemId);
      }

      const query = tx.selectFrom('recipes').where('menu_item_id', '=', menuItemId);
      const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
      const keys = await query
        .select(['menu_item_id', 'version'])
        .orderBy('version', 'desc')
        .limit(request.size)
        .offset(pageOffset(request))
        .execute();
      return pageOf(await this.load(tx, keys.map(toKey)), request, Number(count.total));
    });
  }

  /**
   * `MenuItem.availablePortions` for each requested menu item: the smallest
   * `floor(available / quantity)` over the current recipe lines, computed in PostgreSQL
   * `numeric` so decimals are exact. It is 0 when the menu item is archived or a line uses an
   * inactive ingredient (ADR-007, database-schema.md §9).
   *
   * Pass `tx` to see rows the caller has not committed yet (`POST /menu-items`). Repeated IDs
   * are counted once. The map keys are the IDs in lower case, as PostgreSQL returns them. An
   * unknown ID, or one without a current recipe, is `404 RESOURCE_NOT_FOUND`.
   */
  async getAvailablePortions(
    menuItemIds: readonly string[],
    tx?: Transaction<Database>,
  ): Promise<Map<string, number>> {
    const ids = [...new Set(menuItemIds.map((id) => id.toLowerCase()))];
    const result = new Map<string, number>();
    if (ids.length === 0) {
      return result;
    }

    const rows = await (tx ?? this.database.db)
      .selectFrom('menu_items as m')
      .leftJoin('recipes as r', (join) => join.onRef('r.menu_item_id', '=', 'm.id').on('r.is_current', '=', true))
      .leftJoin('recipe_lines as rl', (join) =>
        join.onRef('rl.menu_item_id', '=', 'r.menu_item_id').onRef('rl.recipe_version', '=', 'r.version'),
      )
      .leftJoin('ingredients as i', 'i.id', 'rl.ingredient_id')
      .leftJoin('inventory as inv', 'inv.ingredient_id', 'rl.ingredient_id')
      .select([
        'm.id',
        'm.active',
        'r.version',
        sql<boolean | null>`bool_and(i.active)`.as('ingredients_active'),
        // A missing inventory row counts as no stock.
        sql<string | null>`min(floor(coalesce(inv.available, 0) / rl.quantity))`.as('portions'),
      ])
      .where('m.id', 'in', ids)
      .groupBy(['m.id', 'm.active', 'r.version'])
      .execute();

    for (const row of rows) {
      if (row.version === null) {
        throw new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
          detail: `Menu item ${row.id} has no current recipe.`,
        });
      }
      const orderable = row.active && row.ingredients_active === true;
      result.set(row.id, orderable ? Math.max(0, Number(row.portions ?? 0)) : 0);
    }
    const missing = ids.filter((id) => !result.has(id));
    if (missing.length > 0) {
      throw menuItemNotFound(missing.join(', '));
    }
    return result;
  }

  /**
   * The current recipe of each ordered menu item, read inside the order transaction (S3-16). It
   * takes no lock: the caller already holds FOR SHARE on the `menu_items` rows, so
   * `replaceRecipe` waits until the order commits.
   *
   * The map keys are the IDs in lower case. An unknown menu item, or one without a current
   * recipe, is not in the map; the caller decides what that means.
   */
  async getCurrentRecipesForOrder(
    tx: Transaction<Database>,
    menuItemIds: readonly string[],
  ): Promise<Map<string, OrderRecipe>> {
    const ids = [...new Set(menuItemIds.map((id) => id.toLowerCase()))];
    const result = new Map<string, OrderRecipe>();
    if (ids.length === 0) {
      return result;
    }

    const rows = await tx
      .selectFrom('recipes as r')
      .innerJoin('recipe_lines as rl', (join) =>
        join.onRef('rl.menu_item_id', '=', 'r.menu_item_id').onRef('rl.recipe_version', '=', 'r.version'),
      )
      .select(['r.menu_item_id', 'r.version', 'rl.ingredient_id', 'rl.quantity'])
      .where('r.is_current', '=', true)
      .where('r.menu_item_id', 'in', ids)
      .orderBy('r.menu_item_id')
      .orderBy('rl.ingredient_id')
      .execute();

    for (const row of rows) {
      const recipe = result.get(row.menu_item_id) ?? { version: row.version, lines: [] };
      recipe.lines.push({ ingredientId: row.ingredient_id, quantity: row.quantity });
      result.set(row.menu_item_id, recipe);
    }
    return result;
  }

  /**
   * Locks the recipe's ingredients FOR SHARE in ascending id order, so none of them can be
   * deactivated before the caller commits, and rejects unknown or inactive ones.
   */
  private async lockActiveIngredients(tx: Transaction<Database>, input: RecipeInput): Promise<void> {
    const ids = input.lines.map((line) => line.ingredientId);
    const rows = await tx
      .selectFrom('ingredients')
      .select(['id', 'active'])
      .where('id', 'in', ids)
      .orderBy('id')
      .forShare()
      .execute();
    const active = new Set(rows.filter((row) => row.active).map((row) => row.id));
    const rejected = ids.filter((id) => !active.has(id.toLowerCase()));
    if (rejected.length > 0) {
      throw new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.INGREDIENT_INACTIVE, 'Ingredient inactive', {
        detail: `A recipe can only use existing, active ingredients. Not usable: ${rejected.join(', ')}.`,
      });
    }
  }

  /** The current version number if its lines equal the input, in any line order; otherwise undefined. */
  private async findCurrentVersionWithLines(
    tx: Transaction<Database>,
    menuItemId: string,
    input: RecipeInput,
  ): Promise<number | undefined> {
    const current = (await this.getCurrentRecipesForOrder(tx, [menuItemId])).get(menuItemId.toLowerCase());
    if (current === undefined || current.lines.length !== input.lines.length) {
      return undefined;
    }
    // recipe_lines.quantity is numeric without a scale, so it reads back as the number that was sent.
    const quantities = new Map(current.lines.map((line) => [line.ingredientId, Number(line.quantity)]));
    const same = input.lines.every((line) => quantities.get(line.ingredientId.toLowerCase()) === line.quantity);
    return same ? current.version : undefined;
  }

  private async insertVersion(
    tx: Transaction<Database>,
    key: RecipeKey,
    input: RecipeInput,
    actorId: string,
  ): Promise<void> {
    await tx
      .insertInto('recipes')
      .values({ menu_item_id: key.menuItemId, version: key.version, is_current: true, updated_by: actorId })
      .execute();
    await tx
      .insertInto('recipe_lines')
      .values(
        input.lines.map((line) => ({
          menu_item_id: key.menuItemId,
          recipe_version: key.version,
          ingredient_id: line.ingredientId,
          quantity: line.quantity,
        })),
      )
      .execute();
  }

  private async loadOne(db: Kysely<Database>, key: RecipeKey): Promise<Recipe> {
    const [recipe] = await this.load(db, [key]);
    return recipe;
  }

  /** Builds the API `Recipe` objects for the given versions, in the order of `keys`. */
  private async load(db: Kysely<Database>, keys: readonly RecipeKey[]): Promise<Recipe[]> {
    if (keys.length === 0) {
      return [];
    }
    const headers = await db
      .selectFrom('recipes as r')
      .innerJoin('menu_items as m', 'm.id', 'r.menu_item_id')
      .innerJoin('users as u', 'u.id', 'r.updated_by')
      .select([
        'r.menu_item_id',
        'r.version',
        'r.is_current',
        'r.updated_at',
        'm.name as menu_item_name',
        'u.id as user_id',
        'u.username',
        'u.full_name',
      ])
      .where((eb) =>
        eb(
          eb.refTuple('r.menu_item_id', 'r.version'),
          'in',
          keys.map((key) => eb.tuple(key.menuItemId, key.version)),
        ),
      )
      .execute();

    const lines = await db
      .selectFrom('recipe_lines as rl')
      .innerJoin('ingredients as i', 'i.id', 'rl.ingredient_id')
      .select(['rl.menu_item_id', 'rl.recipe_version', 'rl.ingredient_id', 'i.name', 'i.unit', 'rl.quantity'])
      .where((eb) =>
        eb(
          eb.refTuple('rl.menu_item_id', 'rl.recipe_version'),
          'in',
          keys.map((key) => eb.tuple(key.menuItemId, key.version)),
        ),
      )
      .orderBy('i.name')
      .orderBy('rl.ingredient_id')
      .execute();

    const linesByKey = new Map<string, RecipeLine[]>();
    for (const line of lines) {
      const id = keyId(line.menu_item_id, line.recipe_version);
      const list = linesByKey.get(id) ?? [];
      list.push({
        ingredientId: line.ingredient_id,
        ingredientName: line.name,
        unit: line.unit,
        quantity: Number(line.quantity),
      });
      linesByKey.set(id, list);
    }

    const byKey = new Map(
      headers.map((header): [string, Recipe] => [
        keyId(header.menu_item_id, header.version),
        {
          menuItemId: header.menu_item_id,
          menuItemName: header.menu_item_name,
          version: header.version,
          current: header.is_current,
          updatedBy: { id: header.user_id, username: header.username, fullName: header.full_name },
          lines: linesByKey.get(keyId(header.menu_item_id, header.version)) ?? [],
          updatedAt: header.updated_at.toISOString(),
        },
      ]),
    );
    return keys.map((key) => {
      const recipe = byKey.get(keyId(key.menuItemId, key.version));
      if (recipe === undefined) {
        throw new Error(`Recipe ${key.menuItemId} v${key.version} disappeared while it was read`);
      }
      return recipe;
    });
  }
}

/** Empty `lines` or a repeated ingredient: the same `422 VALIDATION_FAILED` as RecipeInputDto, for callers that skip the DTO. */
function assertValidLines(input: RecipeInput): void {
  let message: string | undefined;
  if (input.lines.length === 0) {
    message = 'lines must contain at least 1 elements';
  } else {
    const repeats = repeatedIngredientLines(input.lines);
    if (repeats.length > 0) {
      message = repeatedIngredientMessage(repeats);
    }
  }
  if (message !== undefined) {
    throw new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.VALIDATION_FAILED, 'Validation failed', {
      detail: 'One or more fields are invalid.',
      errors: [{ field: 'lines', message }],
    });
  }
}

function menuItemNotFound(menuItemId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `Menu item ${menuItemId} was not found.`,
  });
}

function toKey(row: { menu_item_id: string; version: number }): RecipeKey {
  return { menuItemId: row.menu_item_id, version: row.version };
}

/**
 * Map key of one recipe version. The ID is lower-cased because PostgreSQL returns UUIDs in lower
 * case, while a caller may pass the same UUID in upper case.
 */
function keyId(menuItemId: string, version: number): string {
  return `${menuItemId.toLowerCase()}#${version}`;
}
