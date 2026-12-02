import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { pageOf, pageOffset } from '../../common/pagination/page';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import { toIngredient } from './ingredient.mapper';
import type { Ingredient, IngredientCreateInput, IngredientListRequest, IngredientPage } from './ingredient.types';
import { STOCK_RECORDS, type StockRecords } from './stock-records';

/** Unique constraint on `ingredients.name` (initial schema). */
const UNIQUE_NAME_CONSTRAINT = 'uq_ingredients_name';

/**
 * Ingredients of the catalog (S3-37A, #140): creation with its stock row, lookup and listing.
 *
 * Names are trimmed with JS `trim()` before the blank check and the uniqueness check (#135). The
 * uniqueness check is the database constraint, so it compares names as stored, with their case
 * (case sensitivity is still open, CR3-17).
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
        if (isUniqueViolation(error, UNIQUE_NAME_CONSTRAINT)) {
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

function isUniqueViolation(error: unknown, constraint: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; constraint?: unknown };
  return candidate.code === '23505' && candidate.constraint === constraint;
}
