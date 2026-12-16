import { HttpStatus, Injectable } from '@nestjs/common';
import { sql, type Kysely, type Transaction } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { pageOf, pageOffset, type PageRequest } from '../common/pagination/page';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import type { Database, StockAdjustmentReason, StockMovementType, Unit } from '../database/database.types';
import { readSnapshot } from '../database/snapshot';
import { runInTransaction } from '../database/transaction';
import type {
  InventoryItem,
  InventoryItemPage,
  LowStockAlertList,
  StockAdjustmentInput,
  StockMovement,
  StockMovementPage,
  StockRow,
} from './inventory.types';

export interface InventoryListRequest extends PageRequest {
  /** Case-insensitive part of the ingredient name. */
  search?: string;
  /** Only ingredients with this `active` flag. */
  active?: boolean;
  /** `true`: only active ingredients with `available <= low_stock_threshold`. */
  lowStock?: boolean;
}

/** Filters of `GET /inventory/movements`; all optional and combined with AND. */
export interface StockMovementListRequest extends PageRequest {
  ingredientId?: string;
  orderId?: string;
  type?: StockMovementType;
  /** Movements created at or after this RFC 3339 date-time. */
  from?: string;
  /** Movements created before this RFC 3339 date-time. */
  to?: string;
}

/**
 * Stock levels and manager adjustments (S3-37B). The reservation operations of orders (reserve,
 * consume, release) are Ayşe's (S3-16 to S3-18) and live next to this service in the same
 * module (#140).
 *
 * Methods that take a `tx` run inside the caller's transaction and never commit or roll back.
 * Stock rows are always locked in ascending `ingredient_id` order (ADR-004).
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Locks the `inventory` rows of the given ingredients FOR UPDATE in ascending id order and
   * returns them by ingredient id (lower case). Ingredients without a stock row are not in the
   * map; the caller decides what that means. Shared by adjustments and reservations (#140).
   */
  async lockStockRows(tx: Transaction<Database>, ingredientIds: readonly string[]): Promise<Map<string, StockRow>> {
    const ids = [...new Set(ingredientIds.map((id) => id.toLowerCase()))];
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await tx
      .selectFrom('inventory')
      .select(['ingredient_id', 'on_hand', 'reserved', 'available'])
      .where('ingredient_id', 'in', ids)
      .orderBy('ingredient_id')
      .forUpdate()
      .execute();
    return new Map(
      rows.map((row): [string, StockRow] => [
        row.ingredient_id,
        { ingredientId: row.ingredient_id, onHand: row.on_hand, reserved: row.reserved, available: row.available },
      ]),
    );
  }

  /**
   * Inserts the stock row of an ingredient that the caller has just inserted in `tx`
   * (`POST /ingredients`, S3-37A). `on_hand` and `reserved` start at 0; opening stock is a
   * separate `INITIAL_STOCK` adjustment (database-schema.md §7).
   */
  async createStockRecord(tx: Transaction<Database>, ingredientId: string): Promise<void> {
    await tx.insertInto('inventory').values({ ingredient_id: ingredientId }).execute();
  }

  /**
   * True when the ingredient has physical stock or active reservations, so its unit must not
   * change (`409 RESOURCE_IN_USE` in `PUT /ingredients/{ingredientId}`, S3-37A). Locks the stock
   * row FOR UPDATE until the caller commits, so no reservation can start in between.
   * `404 RESOURCE_NOT_FOUND` if the ingredient has no stock row.
   *
   * Callers must call this before they `UPDATE ingredients`, so the `inventory` row is locked
   * first, in the same order as order creation; the other order can deadlock (#140).
   */
  async isStockInUse(tx: Transaction<Database>, ingredientId: string): Promise<boolean> {
    const row = (await this.lockStockRows(tx, [ingredientId])).get(ingredientId.toLowerCase());
    if (row === undefined) {
      throw ingredientNotFound(ingredientId);
    }
    return Number(row.onHand) > 0 || Number(row.reserved) > 0;
  }

  /**
   * `POST /inventory/adjustments` (MANAGER): changes `on_hand` by `quantityDelta`, writes an
   * `ADJUSTMENT` movement and a `STOCK_ADJUSTED` audit entry, all in one transaction. Also
   * allowed for inactive ingredients. `409 NEGATIVE_AVAILABLE_STOCK` if `on_hand` would end up
   * below `reserved`; `409 DUPLICATE_RESOURCE` for a second `INITIAL_STOCK` of the same ingredient.
   */
  async adjustStock(input: StockAdjustmentInput, actorId: string): Promise<StockMovement> {
    assertValidDelta(input);
    return runInTransaction(this.database.db, async (tx) => {
      const before = (await this.lockStockRows(tx, [input.ingredientId])).get(input.ingredientId.toLowerCase());
      if (before === undefined) {
        throw ingredientNotFound(input.ingredientId);
      }
      // Checked under the row lock, so two parallel requests cannot both pass.
      if (input.reason === 'INITIAL_STOCK' && (await this.hasInitialStock(tx, before.ingredientId))) {
        throw new ProblemException(HttpStatus.CONFLICT, ErrorCode.DUPLICATE_RESOURCE, 'Duplicate resource', {
          detail:
            'The opening stock of this ingredient is already recorded; use another reason, for example PHYSICAL_COUNT_CORRECTION.',
        });
      }

      // The arithmetic and the comparison run in PostgreSQL numeric, so decimals stay exact.
      const after = await tx
        .updateTable('inventory')
        .set((eb) => ({ on_hand: eb('on_hand', '+', String(input.quantityDelta)), updated_at: sql<Date>`now()` }))
        .where('ingredient_id', '=', before.ingredientId)
        .where(sql<boolean>`on_hand + ${input.quantityDelta} >= reserved`)
        .returning(['on_hand', 'reserved'])
        .executeTakeFirst();
      if (after === undefined) {
        throw new ProblemException(HttpStatus.CONFLICT, ErrorCode.NEGATIVE_AVAILABLE_STOCK, 'Negative available stock', {
          detail: `On hand ${before.onHand} with ${input.quantityDelta} would be below the reserved ${before.reserved}.`,
        });
      }

      const movement = await tx
        .insertInto('stock_movements')
        .values((eb) => ({
          ingredient_id: before.ingredientId,
          type: 'ADJUSTMENT',
          // Read after the stock row lock, which a unit change needs too (isStockInUse).
          unit_snapshot: eb
            .selectFrom('ingredients')
            .select('ingredients.unit')
            .where('ingredients.id', '=', before.ingredientId)
            .$asScalar()
            .$notNull(),
          quantity: input.quantityDelta,
          on_hand_after: after.on_hand,
          reserved_after: after.reserved,
          reason: input.reason,
          note: input.note ?? null,
          performed_by: actorId,
        }))
        .returning('id')
        .executeTakeFirstOrThrow();

      await this.audit.record(tx, {
        action: 'STOCK_ADJUSTED',
        entityType: 'INGREDIENT',
        entityId: before.ingredientId,
        actorId,
        reason: input.reason,
        details: {
          movementId: movement.id,
          quantityDelta: String(input.quantityDelta),
          onHandBefore: before.onHand,
          onHandAfter: after.on_hand,
          ...(input.note !== undefined && { note: input.note }),
        },
      });

      return this.loadMovement(tx, movement.id);
    });
  }

  /** `GET /ingredients/{ingredientId}/stock`. */
  async getInventoryItem(ingredientId: string): Promise<InventoryItem> {
    const row = await stockLevels(this.database.db)
      .select(STOCK_LEVEL_COLUMNS)
      .where('inv.ingredient_id', '=', ingredientId)
      .executeTakeFirst();
    if (row === undefined) {
      throw ingredientNotFound(ingredientId);
    }
    return toInventoryItem(row);
  }

  /** `GET /inventory`: stock levels ordered by ingredient name, inactive ingredients included unless `active` is set. */
  async listInventory(request: InventoryListRequest): Promise<InventoryItemPage> {
    return readSnapshot(this.database.db, async (tx) => {
      let query = stockLevels(tx);
      if (request.search !== undefined && request.search !== '') {
        query = query.where('i.name', 'ilike', `%${escapeLike(request.search)}%`);
      }
      if (request.active !== undefined) {
        query = query.where('i.active', '=', request.active);
      }
      if (request.lowStock === true) {
        query = query.where(LOW_STOCK);
      }

      const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
      const rows = await query
        .select(STOCK_LEVEL_COLUMNS)
        // lower() so the order ignores letter case under any database collation
        .orderBy(sql`lower(i.name)`)
        .orderBy('i.name')
        .orderBy('inv.ingredient_id')
        .limit(request.size)
        .offset(pageOffset(request))
        .execute();
      return pageOf(rows.map(toInventoryItem), request, Number(count.total));
    });
  }

  /**
   * `GET /inventory/movements` (MANAGER, S3-38): the stock history, newest first. Movements are
   * only ever inserted, by adjustments here and by reservations in S3-16 to S3-18; nothing in the
   * API updates or deletes them. Filters for an unknown ingredient or order give an empty page.
   */
  async listStockMovements(request: StockMovementListRequest): Promise<StockMovementPage> {
    return readSnapshot(this.database.db, async (tx) => {
      let query = movements(tx);
      if (request.ingredientId !== undefined) {
        query = query.where('sm.ingredient_id', '=', request.ingredientId);
      }
      if (request.orderId !== undefined) {
        query = query.where('sm.order_id', '=', request.orderId);
      }
      if (request.type !== undefined) {
        query = query.where('sm.type', '=', request.type);
      }
      if (request.from !== undefined) {
        query = query.where('sm.created_at', '>=', sql<Date>`${request.from}::timestamptz`);
      }
      if (request.to !== undefined) {
        query = query.where('sm.created_at', '<', sql<Date>`${request.to}::timestamptz`);
      }

      const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
      const rows = await query
        .select(MOVEMENT_COLUMNS)
        // Movements of one transaction share created_at; the id keeps the pages stable.
        .orderBy('sm.created_at', 'desc')
        .orderBy('sm.id', 'desc')
        .limit(request.size)
        .offset(pageOffset(request))
        .execute();
      return pageOf(rows.map(toStockMovement), request, Number(count.total));
    });
  }

  /**
   * `GET /inventory/low-stock-alerts` (MANAGER, S3-38, FR-14): every active ingredient with
   * `available <= low_stock_threshold`, lowest `available` first, then by name. Inactive
   * ingredients give no alert. Computed on each call, so an alert goes away as soon as stock
   * is added.
   */
  async listLowStockAlerts(): Promise<LowStockAlertList> {
    const generatedAt = new Date().toISOString();
    const rows = await stockLevels(this.database.db)
      .select(STOCK_LEVEL_COLUMNS)
      .where(LOW_STOCK)
      .orderBy('inv.available')
      .orderBy(sql`lower(i.name)`)
      .orderBy('i.name')
      .orderBy('inv.ingredient_id')
      .execute();
    return { items: rows.map(toInventoryItem), generatedAt };
  }

  private async hasInitialStock(tx: Transaction<Database>, ingredientId: string): Promise<boolean> {
    const row = await tx
      .selectFrom('stock_movements')
      .select('id')
      .where('ingredient_id', '=', ingredientId)
      .where('reason', '=', 'INITIAL_STOCK')
      .limit(1)
      .executeTakeFirst();
    return row !== undefined;
  }

  private async loadMovement(tx: Transaction<Database>, id: string): Promise<StockMovement> {
    const row = await movements(tx).select(MOVEMENT_COLUMNS).where('sm.id', '=', id).executeTakeFirstOrThrow();
    return toStockMovement(row);
  }
}

function stockLevels(db: Kysely<Database>) {
  return db.selectFrom('inventory as inv').innerJoin('ingredients as i', 'i.id', 'inv.ingredient_id');
}

function movements(db: Kysely<Database>) {
  return db
    .selectFrom('stock_movements as sm')
    .innerJoin('users as u', 'u.id', 'sm.performed_by')
    .innerJoin('ingredients as i', 'i.id', 'sm.ingredient_id');
}

const MOVEMENT_COLUMNS = [
  'sm.id',
  'sm.ingredient_id',
  'i.name as ingredient_name',
  'sm.unit_snapshot',
  'sm.type',
  'sm.quantity',
  'sm.on_hand_after',
  'sm.reserved_after',
  'sm.order_id',
  'sm.reservation_id',
  'sm.reason',
  'sm.note',
  'sm.created_at',
  'u.id as user_id',
  'u.username',
  'u.full_name',
] as const;

function toStockMovement(row: {
  id: string;
  ingredient_id: string;
  ingredient_name: string;
  unit_snapshot: Unit;
  type: StockMovementType;
  quantity: string;
  on_hand_after: string;
  reserved_after: string;
  order_id: string | null;
  reservation_id: string | null;
  reason: StockAdjustmentReason | null;
  note: string | null;
  created_at: Date;
  user_id: string;
  username: string;
  full_name: string;
}): StockMovement {
  return {
    id: row.id,
    ingredientId: row.ingredient_id,
    ingredientName: row.ingredient_name,
    unit: row.unit_snapshot,
    type: row.type,
    quantity: Number(row.quantity),
    onHandAfter: Number(row.on_hand_after),
    reservedAfter: Number(row.reserved_after),
    ...(row.order_id !== null && { orderId: row.order_id }),
    ...(row.reservation_id !== null && { reservationId: row.reservation_id }),
    ...(row.reason !== null && { reason: row.reason }),
    ...(row.note !== null && { note: row.note }),
    performedBy: { id: row.user_id, username: row.username, fullName: row.full_name },
    createdAt: row.created_at.toISOString(),
  };
}

/** `InventoryItem.lowStock`: the ingredient is active and `available <= low_stock_threshold` (database-schema.md §9). */
const LOW_STOCK = sql<boolean>`(i.active and inv.available <= i.low_stock_threshold)`;

const STOCK_LEVEL_COLUMNS = [
  'inv.ingredient_id',
  'i.name',
  'i.active',
  'i.unit',
  'i.low_stock_threshold',
  'inv.on_hand',
  'inv.reserved',
  'inv.available',
  'inv.updated_at',
  LOW_STOCK.as('low_stock'),
] as const;

/** The same rules as StockAdjustmentInputDto, for callers that skip the DTO. */
function assertValidDelta(input: StockAdjustmentInput): void {
  let message: string | undefined;
  if (!Number.isFinite(input.quantityDelta) || input.quantityDelta === 0) {
    message = 'quantityDelta must be a non-zero number';
  } else if (input.reason === 'INITIAL_STOCK' && input.quantityDelta < 0) {
    message = 'quantityDelta must be positive when reason is INITIAL_STOCK';
  }
  if (message !== undefined) {
    throw new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.VALIDATION_FAILED, 'Validation failed', {
      detail: 'One or more fields are invalid.',
      errors: [{ field: 'quantityDelta', message }],
    });
  }
}

function ingredientNotFound(ingredientId: string): ProblemException {
  return new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
    detail: `Ingredient ${ingredientId} was not found.`,
  });
}

/** `%`, `_` and `\` in a search term match themselves, not as LIKE wildcards. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function toInventoryItem(row: {
  ingredient_id: string;
  name: string;
  active: boolean;
  unit: InventoryItem['unit'];
  low_stock_threshold: string;
  on_hand: string;
  reserved: string;
  available: string;
  updated_at: Date;
  low_stock: boolean;
}): InventoryItem {
  return {
    ingredientId: row.ingredient_id,
    ingredientName: row.name,
    ingredientActive: row.active,
    unit: row.unit,
    onHand: Number(row.on_hand),
    reserved: Number(row.reserved),
    available: Number(row.available),
    lowStockThreshold: Number(row.low_stock_threshold),
    lowStock: row.low_stock,
    updatedAt: row.updated_at.toISOString(),
  };
}
