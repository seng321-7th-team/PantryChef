import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { pageOf, pageOffset } from '../../common/pagination/page';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { compareCodeUnits } from '../../common/sort/compare-code-units';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { runInTransaction } from '../../database/transaction';
import { toIngredient } from './ingredient.mapper';
import { INGREDIENT_AUDIT, type IngredientAudit } from './ingredient-audit';
import type {
  Ingredient,
  IngredientCreateInput,
  IngredientForOrder,
  IngredientListRequest,
  IngredientPage,
  IngredientUpdateInput,
} from './ingredient.types';
import { STOCK_RECORDS, type StockRecords } from './stock-records';

/**
 * The database's unique name rule, under either schema: `uq_ingredients_name` (exact match, initial
 * schema) and `uq_ingredients_name_lower` (unique on `lower(name)`, the S3-15 follow-up in #180).
 * A violation of either one is `409 DUPLICATE_RESOURCE`, so the mapping is right before and after
 * that migration, and after its `down()`.
 */
const UNIQUE_NAME_CONSTRAINTS: ReadonlySet<string> = new Set(['uq_ingredients_name', 'uq_ingredients_name_lower']);

/** How often an update is tried again when the ingredient changed between reading and writing it. */
const MAX_UPDATE_ATTEMPTS = 3;

/**
 * Runs one update attempt inside a savepoint. When the attempt answers `undefined` (its conditional
 * write missed because another transaction changed the row), rolling back to the savepoint releases
 * the row locks it took. PostgreSQL keeps the lock of a missed `UPDATE` that re-checked a newer row
 * version until the transaction or the savepoint ends, so without this the next attempt would lock
 * the stock row after the ingredient row, the reverse of the agreed order (#140). An error ends the
 * whole transaction, so the savepoint needs no cleanup then.
 */
async function inSavepoint<T>(tx: Transaction<Database>, attempt: () => Promise<T | undefined>): Promise<T | undefined> {
  await sql`savepoint ingredient_attempt`.execute(tx);
  const result = await attempt();
  if (result === undefined) {
    await sql`rollback to savepoint ingredient_attempt`.execute(tx);
  } else {
    await sql`release savepoint ingredient_attempt`.execute(tx);
  }
  return result;
}

/**
 * Ingredients of the catalog (S3-37A, #140): creation with its stock row, lookup, listing, update,
 * deactivation and reactivation.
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
    @Inject(INGREDIENT_AUDIT) private readonly audit: IngredientAudit,
  ) {}

  /**
   * `POST /ingredients`: inserts an active ingredient and its zero stock row in one transaction.
   * If either step fails, nothing is created. A name that already exists (also inactive) is
   * `409 DUPLICATE_RESOURCE`.
   */
  async createIngredient(input: IngredientCreateInput): Promise<Ingredient> {
    const name = checkedName(input);

    return this.database.db.transaction().execute(async (tx) => {
      let row;
      try {
        row = await tx
          .insertInto('ingredients')
          .values({ name, unit: input.unit, low_stock_threshold: input.lowStockThreshold })
          .returningAll()
          .executeTakeFirstOrThrow();
      } catch (error) {
        throw duplicateNameOr(error, name);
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
    const ids = [...new Set(ingredientIds.map((id) => id.toLowerCase()))].sort(compareCodeUnits);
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
      throw ingredientNotFound(ingredientId);
    }
    return toIngredient(row);
  }

  /**
   * `PUT /ingredients/{ingredientId}`: replaces name, unit, threshold and `active`; stock is not
   * touched. The name follows the create rules, and keeping the ingredient's own name is not a
   * conflict. A unit change first calls `isStockInUse`, which locks the stock row before the
   * ingredient is updated (#140); stock or reserved stock is `409 RESOURCE_IN_USE`. A change of
   * `active` writes `INGREDIENT_DEACTIVATED` or `INGREDIENT_REACTIVATED` in the same transaction.
   *
   * Each attempt runs in a savepoint (see `inSavepoint`), so a retry after a concurrent change
   * starts without locks and locks the stock row first again. The transaction runs through
   * `runInTransaction`, so a deadlock (`40P01`) or serialization failure is retried as a whole.
   */
  async updateIngredient(ingredientId: string, input: IngredientUpdateInput, actorId: string): Promise<Ingredient> {
    const name = checkedName(input);

    return runInTransaction(this.database.db, async (tx) => {
      for (let attempt = 1; attempt <= MAX_UPDATE_ATTEMPTS; attempt += 1) {
        const outcome = await inSavepoint(tx, async () => {
          const current = await tx
            .selectFrom('ingredients')
            .select(['unit', 'active'])
            .where('id', '=', ingredientId)
            .executeTakeFirst();
          if (current === undefined) {
            throw ingredientNotFound(ingredientId);
          }
          if (input.unit !== current.unit && (await this.stockRecords.isStockInUse(tx, ingredientId))) {
            throw new ProblemException(HttpStatus.CONFLICT, ErrorCode.RESOURCE_IN_USE, 'Resource in use', {
              detail: 'The unit cannot be changed while the ingredient has stock or reserved stock.',
            });
          }

          // Only if unit and active are still as read: the stock check and the audit decision rely on them.
          let updated;
          try {
            updated = await tx
              .updateTable('ingredients')
              .set({
                name,
                unit: input.unit,
                low_stock_threshold: input.lowStockThreshold,
                active: input.active,
                updated_at: sql<Date>`now()`,
              })
              .where('id', '=', ingredientId)
              .where('unit', '=', current.unit)
              .where('active', '=', current.active)
              .returningAll()
              .executeTakeFirst();
          } catch (error) {
            throw duplicateNameOr(error, name);
          }
          return updated === undefined ? undefined : { row: updated, wasActive: current.active };
        });
        if (outcome === undefined) {
          continue; // changed by another transaction since it was read: read and decide again
        }

        const { row, wasActive } = outcome;
        if (row.active !== wasActive) {
          await this.audit.record(tx, {
            action: row.active ? 'INGREDIENT_REACTIVATED' : 'INGREDIENT_DEACTIVATED',
            entityType: 'INGREDIENT',
            entityId: row.id,
            actorId,
          });
        }
        return toIngredient(row);
      }
      throw new Error(`Ingredient ${ingredientId} kept changing while it was being updated.`);
    });
  }

  /**
   * `DELETE /ingredients/{ingredientId}`: sets `active` to `false` and writes
   * `INGREDIENT_DEACTIVATED` in the same transaction. Nothing is deleted and stock is not touched.
   * An ingredient that is already inactive is returned unchanged, without an audit entry. Attempts
   * run in savepoints and the transaction through `runInTransaction`, as for `updateIngredient`.
   */
  async deactivateIngredient(ingredientId: string, actorId: string): Promise<Ingredient> {
    return runInTransaction(this.database.db, async (tx) => {
      for (let attempt = 1; attempt <= MAX_UPDATE_ATTEMPTS; attempt += 1) {
        const outcome = await inSavepoint(tx, async () => {
          const updated = await tx
            .updateTable('ingredients')
            .set({ active: false, updated_at: sql<Date>`now()` })
            .where('id', '=', ingredientId)
            .where('active', '=', true)
            .returningAll()
            .executeTakeFirst();
          if (updated !== undefined) {
            return { row: updated, changed: true };
          }

          const existing = await tx.selectFrom('ingredients').selectAll().where('id', '=', ingredientId).executeTakeFirst();
          if (existing === undefined) {
            throw ingredientNotFound(ingredientId);
          }
          // Still active: reactivated by another transaction in between, so try again.
          return existing.active ? undefined : { row: existing, changed: false };
        });
        if (outcome === undefined) {
          continue;
        }

        if (outcome.changed) {
          await this.audit.record(tx, {
            action: 'INGREDIENT_DEACTIVATED',
            entityType: 'INGREDIENT',
            entityId: outcome.row.id,
            actorId,
          });
        }
        return toIngredient(outcome.row);
      }
      throw new Error(`Ingredient ${ingredientId} kept changing while it was being deactivated.`);
    });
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

/**
 * The trimmed name, after the checks that are repeated here for callers that skip the DTOs.
 * PostgreSQL's numeric accepts NaN and Infinity, and both pass `low_stock_threshold >= 0`, so the
 * threshold check can't be left to the database.
 */
function checkedName(input: IngredientCreateInput): string {
  const name = input.name.trim();
  if (name === '') {
    throw validationFailed('name', 'name must not be blank');
  }
  if (!Number.isFinite(input.lowStockThreshold) || input.lowStockThreshold < 0) {
    throw validationFailed('lowStockThreshold', 'lowStockThreshold must be a finite number of at least 0');
  }
  return name;
}

function ingredientNotFound(ingredientId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `Ingredient ${ingredientId} was not found.`,
  });
}

/** `409 DUPLICATE_RESOURCE` for a violation of the unique name rule (create and update); any other error unchanged. */
function duplicateNameOr(error: unknown, name: string): unknown {
  if (isUniqueNameViolation(error)) {
    return new ProblemException(HttpStatus.CONFLICT, ErrorCode.DUPLICATE_RESOURCE, 'Duplicate resource', {
      detail: `An ingredient named "${name}" already exists.`,
    });
  }
  return error;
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
