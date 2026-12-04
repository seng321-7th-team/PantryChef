import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import type { Database, Unit } from '../database/database.types';

/**
 * An `inventory` row that the caller has locked FOR UPDATE. Same fields as `StockRow` in
 * backend/src/inventory/inventory.types.ts of #162 (40c9c63), which `InventoryService.lockStockRows`
 * returns. Declared here, structurally, so that this file depends neither on the orders module nor
 * on #162; stage 2 of S3-16 switches to the real type. Values are exact `numeric` strings.
 */
export interface LockedStockRow {
  ingredientId: string;
  onHand: string;
  reserved: string;
  available: string;
}

/** One reservation to create: an order item and one ingredient of its recipe. */
export interface ReservationLine {
  orderItemId: string;
  ingredientId: string;
  /** Saved as `reservations.ingredient_name_snapshot`. */
  ingredientName: string;
  /** Saved as `reservations.unit_snapshot`. */
  unit: Unit;
  /** The recipe line's quantity for one portion: `recipe_lines.quantity` as exact `numeric` text. */
  quantityPerPortion: string;
  /** Ordered portions of the item: `order_items.quantity`, 1–50. */
  portions: number;
}

export interface ReserveForOrderInput {
  orderId: string;
  /** The waiter who creates the order: `stock_movements.performed_by`. */
  performedBy: string;
  /** At least one line; each (order item, ingredient) pair at most once. */
  lines: readonly ReservationLine[];
  /**
   * The `inventory` rows of every ingredient in `lines`, locked FOR UPDATE by the caller in this
   * transaction, keyed by ingredient id in lower case (the map `lockStockRows` returns).
   */
  lockedStock: ReadonlyMap<string, LockedStockRow>;
}

/** `order_items.quantity` limits (`ck_order_items_quantity`, `OrderItemInput.quantity`). */
const MIN_PORTIONS = 1;
const MAX_PORTIONS = 50;

/** Exact decimal text as PostgreSQL prints `numeric`: no sign, no exponent. */
const NUMERIC_TEXT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

/**
 * Ingredient reservations of a new order (S3-16 decision K2, ADR-002: the Inventory module owns
 * `reservations`, `stock_movements` and `inventory`).
 *
 * Runs in the caller's transaction and never commits or rolls back. Not registered in a module
 * yet (S3-16 stage 2, after #162).
 */
@Injectable()
export class ReservationsService {
  /**
   * Reserves the ingredients of a new `PENDING` order, after the caller has checked that every
   * ingredient has enough available stock under the row locks (the check is not repeated here):
   *
   * 1. one `ACTIVE` reservation per line, `quantity = quantityPerPortion × portions`;
   * 2. one `RESERVE` stock movement per reservation, with `on_hand_after = on_hand` and
   *    `reserved_after` = the row's `reserved` plus the running total of this order's reservations
   *    of that ingredient, in the order of the items (`order_items.line_no`);
   * 3. `inventory.reserved` grows by the total of each ingredient; `on_hand` does not change.
   *
   * All arithmetic is PostgreSQL `numeric`, never a JavaScript number. The statements read the
   * locked rows themselves, so movements and the new `reserved` come from the same values; the
   * map only proves that every row is locked. No audit entry (order creation is not audited).
   *
   * Input that breaks these rules is a programming error and throws a plain Error (500), before
   * anything is written. Should a database CHECK still fail, the caller's transaction rolls back.
   */
  async reserveForOrder(tx: Transaction<Database>, input: ReserveForOrderInput): Promise<void> {
    assertValidInput(input);

    const reservations = await tx
      .insertInto('reservations')
      .values(
        input.lines.map((line) => ({
          order_id: input.orderId,
          order_item_id: line.orderItemId,
          ingredient_id: line.ingredientId,
          ingredient_name_snapshot: line.ingredientName,
          unit_snapshot: line.unit,
          quantity: sql<string>`cast(${line.quantityPerPortion} as numeric) * cast(${line.portions} as integer)`,
          status: 'ACTIVE' as const,
        })),
      )
      .returning(['id', 'ingredient_id'])
      .execute();
    const reservationIds = reservations.map((reservation) => reservation.id);

    const movements = await sql`
      INSERT INTO stock_movements
          (ingredient_id, order_id, reservation_id, type, quantity, on_hand_after, reserved_after, performed_by)
      SELECT r.ingredient_id, r.order_id, r.id, 'RESERVE', r.quantity, inv.on_hand,
             inv.reserved + sum(r.quantity) OVER (
                 PARTITION BY r.ingredient_id ORDER BY oi.line_no
                 ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW),
             cast(${input.performedBy} as uuid)
      FROM reservations AS r
      JOIN order_items AS oi ON oi.id = r.order_item_id
      JOIN inventory AS inv ON inv.ingredient_id = r.ingredient_id
      WHERE r.id = ANY(cast(${reservationIds} as uuid[]))`.execute(tx);
    expectAffected('RESERVE stock movements', movements.numAffectedRows, reservationIds.length);

    const stock = await sql`
      UPDATE inventory AS inv
      SET reserved = inv.reserved + totals.quantity, updated_at = now()
      FROM (SELECT ingredient_id, sum(quantity) AS quantity
            FROM reservations
            WHERE id = ANY(cast(${reservationIds} as uuid[]))
            GROUP BY ingredient_id) AS totals
      WHERE inv.ingredient_id = totals.ingredient_id`.execute(tx);
    expectAffected('inventory rows', stock.numAffectedRows, new Set(reservations.map((row) => row.ingredient_id)).size);
  }
}

function assertValidInput({ lines, lockedStock }: ReserveForOrderInput): void {
  if (lines.length === 0) {
    throw new Error('reserveForOrder needs at least one reservation line.');
  }
  const pairs = new Set<string>();
  const notLocked = new Set<string>();
  for (const line of lines) {
    if (!Number.isInteger(line.portions) || line.portions < MIN_PORTIONS || line.portions > MAX_PORTIONS) {
      throw new Error(`Reservation portions must be an integer from ${MIN_PORTIONS} to ${MAX_PORTIONS}, not ${line.portions}.`);
    }
    if (!NUMERIC_TEXT.test(line.quantityPerPortion) || !/[1-9]/.test(line.quantityPerPortion)) {
      throw new Error(`Reservation quantity per portion must be a positive exact decimal, not "${line.quantityPerPortion}".`);
    }
    const ingredientId = line.ingredientId.toLowerCase();
    const pair = `${line.orderItemId.toLowerCase()}/${ingredientId}`;
    if (pairs.has(pair)) {
      throw new Error(`Order item ${line.orderItemId} reserves ingredient ${line.ingredientId} more than once.`);
    }
    pairs.add(pair);
    if (!lockedStock.has(ingredientId)) {
      notLocked.add(ingredientId);
    }
  }
  if (notLocked.size > 0) {
    throw new Error(`The stock rows of ingredients ${[...notLocked].sort().join(', ')} are not locked by the caller.`);
  }
}

function expectAffected(what: string, actual: bigint | undefined, expected: number): void {
  if (actual !== BigInt(expected)) {
    throw new Error(`Expected to write ${expected} ${what}, wrote ${actual ?? 'an unknown number of'}.`);
  }
}
