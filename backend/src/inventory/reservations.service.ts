import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { compareCodeUnits } from '../common/sort/compare-code-units';
import type { Database, Unit } from '../database/database.types';
import type { StockRow } from './inventory.types';

/** One reservation to create: an order item and one ingredient of its recipe. */
export interface ReservationLine {
  orderItemId: string;
  ingredientId: string;
  /** Saved as `reservations.ingredient_name_snapshot`. */
  ingredientName: string;
  /** Saved as `reservations.unit_snapshot`; every movement of the reservation copies it. */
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
  lockedStock: ReadonlyMap<string, StockRow>;
}

/** The order whose `ACTIVE` reservations a status change resolves (S3-17, S3-18). */
export interface ResolveReservationsInput {
  orderId: string;
  /** The user who changes the order's status: `stock_movements.performed_by`. */
  performedBy: string;
  /** The time of the change (`OrdersRepository.readStatusChangeTime`): `reservations.resolved_at` and `stock_movements.created_at`. */
  at: string;
}

/** How a status change resolves the `ACTIVE` reservations of an order. */
interface Resolution {
  status: 'CONSUMED' | 'RELEASED';
  movement: 'CONSUME' | 'RELEASE';
  /** CONSUME lowers `on_hand` as well as `reserved`; RELEASE lowers only `reserved`. */
  deductsOnHand: boolean;
}

const RESOLUTIONS = {
  CONSUME: { status: 'CONSUMED', movement: 'CONSUME', deductsOnHand: true },
  RELEASE: { status: 'RELEASED', movement: 'RELEASE', deductsOnHand: false },
} as const satisfies Record<string, Resolution>;

/** `order_items.quantity` limits (`ck_order_items_quantity`, `OrderItemInput.quantity`). */
const MIN_PORTIONS = 1;
const MAX_PORTIONS = 50;

/** Exact decimal text as PostgreSQL prints `numeric`: no sign, no exponent. */
const NUMERIC_TEXT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

/**
 * Ingredient reservations of an order (S3-16 decision K2, ADR-002: the Inventory module owns
 * `reservations`, `stock_movements` and `inventory`): reserved when the order is created (S3-16),
 * consumed when its preparation starts (S3-17), released when it is cancelled while `PENDING`
 * (S3-18).
 *
 * Runs in the caller's transaction and never commits or rolls back. Registered and exported by
 * InventoryModule; `OrdersService.createOrder` (S3-16) and `OrderStatusService` (S3-17, S3-18)
 * call it.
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
          (ingredient_id, order_id, reservation_id, type, unit_snapshot, quantity, on_hand_after, reserved_after, performed_by)
      SELECT r.ingredient_id, r.order_id, r.id, 'RESERVE', r.unit_snapshot, r.quantity, inv.on_hand,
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

  /**
   * Starts the preparation of an order (`PENDING → PREPARING`, S3-17), exactly once:
   *
   * 1. locks the `inventory` rows of the order's `ACTIVE` reservations FOR UPDATE, in ascending
   *    ingredient id (the order of `InventoryService.lockStockRows`);
   * 2. every `ACTIVE` reservation of the order becomes `CONSUMED` with `resolved_at = input.at`;
   * 3. one `CONSUME` stock movement per reservation, with `quantity = -reservation quantity`,
   *    `on_hand_after` and `reserved_after` = the row's values minus the running total of this
   *    order's reservations of that ingredient, in the order of the items (`order_items.line_no`);
   * 4. `inventory.on_hand` and `inventory.reserved` both fall by the total of each ingredient, so
   *    `available` does not change a second time.
   *
   * The caller must hold the order row lock (`SELECT … FOR UPDATE`, lock order K13: `orders` →
   * `inventory`) and must have checked that the order is `PENDING`; a second consumption is
   * impossible because no reservation is `ACTIVE` any more, and `uq_stock_movements_one_consume`
   * rejects one anyway. All arithmetic is PostgreSQL `numeric`. An order without an `ACTIVE`
   * reservation, or one whose stock row is missing, breaks an invariant: plain Error (500).
   */
  consumeForOrder(tx: Transaction<Database>, input: ResolveReservationsInput): Promise<void> {
    return this.resolveForOrder(tx, input, RESOLUTIONS.CONSUME);
  }

  /**
   * Cancels a `PENDING` order (`PENDING → CANCELLED`, S3-18): the same four steps as
   * consumeForOrder, except that the reservations become `RELEASED`, each gets a `RELEASE` movement
   * with `on_hand_after = on_hand`, and only `inventory.reserved` falls; `on_hand` does not change,
   * so `available` grows by the released quantity. Same caller rules: order lock held, order
   * `PENDING`. A late cancellation never calls this (stock is not restored, ADR-006).
   */
  releaseForOrder(tx: Transaction<Database>, input: ResolveReservationsInput): Promise<void> {
    return this.resolveForOrder(tx, input, RESOLUTIONS.RELEASE);
  }

  /** Steps 1 to 4 of consumeForOrder and releaseForOrder. */
  private async resolveForOrder(tx: Transaction<Database>, input: ResolveReservationsInput, resolution: Resolution): Promise<void> {
    const locked = await this.lockStockOfActiveReservations(tx, input.orderId);

    const reservations = await tx
      .updateTable('reservations')
      .set({ status: resolution.status, resolved_at: sql<Date>`${input.at}::timestamptz` })
      .where('order_id', '=', input.orderId)
      .where('status', '=', 'ACTIVE')
      .returning(['id', 'ingredient_id'])
      .execute();
    assertResolvable(input.orderId, reservations, locked);
    const reservationIds = reservations.map((reservation) => reservation.id);

    // Constant SQL per resolution; only the ids and the user are parameters.
    const onHandAfter = resolution.deductsOnHand ? sql`inv.on_hand - sum(r.quantity) OVER running` : sql`inv.on_hand`;
    const movements = await sql`
      INSERT INTO stock_movements
          (ingredient_id, order_id, reservation_id, type, unit_snapshot, quantity, on_hand_after, reserved_after, performed_by, created_at)
      SELECT r.ingredient_id, r.order_id, r.id, ${sql.lit(resolution.movement)}, r.unit_snapshot, -r.quantity,
             ${onHandAfter},
             inv.reserved - sum(r.quantity) OVER running,
             cast(${input.performedBy} as uuid),
             cast(${input.at} as timestamptz)
      FROM reservations AS r
      JOIN order_items AS oi ON oi.id = r.order_item_id
      JOIN inventory AS inv ON inv.ingredient_id = r.ingredient_id
      WHERE r.id = ANY(cast(${reservationIds} as uuid[]))
      WINDOW running AS (PARTITION BY r.ingredient_id ORDER BY oi.line_no ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)`.execute(tx);
    expectAffected(`${resolution.movement} stock movements`, movements.numAffectedRows, reservationIds.length);

    const onHand = resolution.deductsOnHand ? sql`on_hand = inv.on_hand - totals.quantity,` : sql``;
    const stock = await sql`
      UPDATE inventory AS inv
      SET ${onHand} reserved = inv.reserved - totals.quantity, updated_at = now()
      FROM (SELECT ingredient_id, sum(quantity) AS quantity
            FROM reservations
            WHERE id = ANY(cast(${reservationIds} as uuid[]))
            GROUP BY ingredient_id) AS totals
      WHERE inv.ingredient_id = totals.ingredient_id`.execute(tx);
    expectAffected('inventory rows', stock.numAffectedRows, new Set(reservations.map((row) => row.ingredient_id)).size);
  }

  /**
   * Locks the `inventory` rows of the order's `ACTIVE` reservations FOR UPDATE in ascending
   * ingredient id, and returns their ids. Only `inventory` is locked (`FOR UPDATE OF`); the
   * reservations themselves are protected by the caller's order lock.
   */
  private async lockStockOfActiveReservations(tx: Transaction<Database>, orderId: string): Promise<Set<string>> {
    const rows = await tx
      .selectFrom('inventory')
      .select('inventory.ingredient_id')
      .where('inventory.ingredient_id', 'in', (eb) =>
        eb
          .selectFrom('reservations')
          .select('reservations.ingredient_id')
          .where('reservations.order_id', '=', orderId)
          .where('reservations.status', '=', 'ACTIVE'),
      )
      .orderBy('inventory.ingredient_id')
      .forUpdate(['inventory'])
      .execute();
    return new Set(rows.map((row) => row.ingredient_id));
  }
}

/** A status change resolves at least one reservation, and only those whose stock row it locked. */
function assertResolvable(orderId: string, reservations: ReadonlyArray<{ ingredient_id: string }>, locked: ReadonlySet<string>): void {
  if (reservations.length === 0) {
    throw new Error(`Order ${orderId} has no ACTIVE reservation; every order reserves at least one ingredient.`);
  }
  const notLocked = [...new Set(reservations.map((reservation) => reservation.ingredient_id))].filter((id) => !locked.has(id));
  if (notLocked.length > 0) {
    throw new Error(`The stock rows of ingredients ${notLocked.sort(compareCodeUnits).join(', ')} were not locked before their reservations changed.`);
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
    throw new Error(`The stock rows of ingredients ${[...notLocked].sort(compareCodeUnits).join(', ')} are not locked by the caller.`);
  }
}

function expectAffected(what: string, actual: bigint | undefined, expected: number): void {
  if (actual !== BigInt(expected)) {
    throw new Error(`Expected to write ${expected} ${what}, wrote ${actual ?? 'an unknown number of'}.`);
  }
}
