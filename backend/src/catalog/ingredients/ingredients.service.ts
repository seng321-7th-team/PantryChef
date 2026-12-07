import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { pageOf, pageOffset } from '../../common/pagination/page';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { toIngredient } from './ingredient.mapper';
import type {
  Ingredient,
  IngredientCreateInput,
  IngredientForOrder,
  IngredientListRequest,
  IngredientPage,
} from './ingredient.types';
import { STOCK_RECORDS, type StockRecords } from './stock-records';

/**
 * The database's unique name rule, under either schema: `uq_ingredients_name` (exact match, initial
 * schema) and `uq_ingredients_name_lower` (unique on `lower(name)`, the S3-15 follow-up in #180).
 * A violation of either one is `409 DUPLICATE_RESOURCE`, so the mapping is right before and after
 * that migration, and after its `down()`.
 */
const UNIQUE_NAME_CONSTRAINTS: ReadonlySet<string> = new Set(['uq_ingredients_name', 'uq_ingredients_name_lower']);

/**
 * Ingredients of the catalog (S3-37A, #140): creation with its stock row, lookup and listing.
 *
 * Names are trimmed with JS `trim()` before the blank check and the uniqueness check (#135). The
 * decided rule is that names are unique ignoring letter case, inactive ones included (CR3-17). The
 * check is the database's unique name index, with no check here first, so it compares what the
 * current schema enforces: exact names on the initial schema, `lower(name)` once #180 is applied.
 * How `lower()` treats letters depends on the database locale, which no decision pins down yet.
 */
@Injectable()
export class IngredientsService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(STOCK_RECORDS) private readonly stockRecords: StockRecords,
  ) {}

  /**
   * `POST /ingredients`: inserts an active ingredient and its zero stock row in one transaction.
   * If either step fails, nothing is created. A name that already exists (also inactive) is
   * `409 DUPLICATE_RESOURCE`.
   */
  async createIngredient(input: IngredientCreateInput): Promise<Ingredient> {
    // Re-checked here for callers that skip CreateIngredientDto. PostgreSQL's numeric accepts NaN
    // and Infinity, and both pass `low_stock_threshold >= 0`, so the check can't be left to the database.
    const name = input.name.trim();
    if (name === '') {
      throw validationFailed('name', 'name must not be blank');
    }
    if (!Number.isFinite(input.lowStockThreshold) || input.lowStockThreshold < 0) {
      throw validationFailed('lowStockThreshold', 'lowStockThreshold must be a finite number of at least 0');
    }

    return this.database.db.transaction().execute(async (tx) => {
      let row;
      try {
        row = await tx
          .insertInto('ingredients')
          .values({ name, unit: input.unit, low_stock_threshold: input.lowStockThreshold })
          .returningAll()
          .executeTakeFirstOrThrow();
      } catch (error) {
        if (isUniqueNameViolation(error)) {
          throw new ProblemException(HttpStatus.CONFLICT, ErrorCode.DUPLICATE_RESOURCE, 'Duplicate resource', {
            detail: `An ingredient named "${name}" already exists.`,
          });
        }
        throw error;
      }
      await this.stockRecords.createStockRecord(tx, row.id);
      return toIngredient(row);
    });
  }

  /**
   * For `POST /orders` (S3-16): name, unit and `active` of the given ingredients, read in the
   * caller's transaction with one query. No row lock: an order that races with a deactivation
   * counts as created before it (#170). Inactive ingredients are included; the caller decides.
   *
   * IDs are compared in lower case and repeated IDs are read once. The map is keyed by the stored
   * id (lower case); IDs that don't exist are missing from it. An empty list sends no query.
   */
  async getIngredientsForOrder(
    tx: Transaction<Database>,
    ingredientIds: readonly string[],
  ): Promise<Map<string, IngredientForOrder>> {
    const ids = [...new Set(ingredientIds.map((id) => id.toLowerCase()))].sort();
    if (ids.length === 0) {
      return new Map();
    }

    const rows = await tx.selectFrom('ingredients').select(['id', 'name', 'unit', 'active']).where('id', 'in', ids).execute();
    return new Map(rows.map((row): [string, IngredientForOrder] => [row.id, { name: row.name, unit: row.unit, active: row.active }]));
  }

  /** `GET /ingredients/{ingredientId}`. */
  async getIngredient(ingredientId: string): Promise<Ingredient> {
    const row = await this.database.db
      .selectFrom('ingredients')
      .selectAll()
      .where('id', '=', ingredientId)
      .executeTakeFirst();
    if (row === undefined) {
      throw new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
        detail: `Ingredient ${ingredientId} was not found.`,
      });
    }
    return toIngredient(row);
  }

  /** `GET /ingredients`: ordered by name without case; inactive ingredients are included unless `active` is set. */
  async listIngredients(request: IngredientListRequest): Promise<IngredientPage> {
    let query = this.database.db.selectFrom('ingredients');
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
    return pageOf(rows.map(toIngredient), request, Number(count.total));
  }
}

/** `%`, `_` and `\` in a search term match themselves, not as LIKE wildcards. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function validationFailed(field: string, message: string): ProblemException {
  return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.VALIDATION_FAILED, 'Validation failed', {
    detail: 'One or more fields are invalid.',
    errors: [{ field, message }],
  });
}

/** A PostgreSQL unique violation (`23505`) of the unique name rule; anything else is not. */
function isUniqueNameViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; constraint?: unknown };
  return candidate.code === '23505' && typeof candidate.constraint === 'string' && UNIQUE_NAME_CONSTRAINTS.has(candidate.constraint);
}
