import type { UserSummary } from '../users/users.service';
import type {
  Cancellation,
  Order,
  OrderItem,
  OrderItemRow,
  OrderRow,
  PageMeta,
  StatusChange,
  StatusHistoryRow,
} from './order.types';

/**
 * Rows → `Order` (api/openapi.yaml 0.3.0). Column names follow database-schema.md §9.
 *
 * - `numeric` and `bigint` arrive as strings and leave as numbers (`totalPrice`,
 *   `unitPrice`, `orderNumber`).
 * - `timestamptz` leaves as an ISO 8601 date-time in UTC.
 * - A NULL column becomes a missing optional property, never `null`.
 * - Properties are created in the order of the contract schema.
 */

function isoDateTime(value: Date | string): string {
  return new Date(value).toISOString();
}

/** The summary of a user that a foreign key guarantees; a missing one is a server error. */
export function summaryOf(users: ReadonlyMap<string, UserSummary>, id: string): UserSummary {
  const summary = users.get(id);
  if (summary === undefined) {
    throw new Error(`No user summary was loaded for user ${id}.`);
  }
  return summary;
}

/** User IDs that `toOrder` needs summaries for: creator, history and cancellation. */
export function referencedUserIds(orders: readonly OrderRow[], history: readonly StatusHistoryRow[]): string[] {
  const ids = new Set<string>();
  for (const order of orders) {
    ids.add(order.created_by);
    if (order.cancelled_by !== null) {
      ids.add(order.cancelled_by);
    }
  }
  for (const change of history) {
    ids.add(change.changed_by);
  }
  return [...ids];
}

export function toOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    menuItemId: row.menu_item_id,
    menuItemName: row.menu_item_name_snapshot,
    quantity: row.quantity,
    unitPrice: Number(row.unit_price),
    recipeVersion: row.recipe_version,
    ...(row.note !== null && { note: row.note }),
  };
}

export function toStatusChange(row: StatusHistoryRow, users: ReadonlyMap<string, UserSummary>): StatusChange {
  return {
    ...(row.from_status !== null && { fromStatus: row.from_status }),
    toStatus: row.to_status,
    changedBy: summaryOf(users, row.changed_by),
    changedAt: isoDateTime(row.changed_at),
    ...(row.reason !== null && { reason: row.reason }),
  };
}

/** `Cancellation`, present only when the cancellation columns are filled (ck_orders_cancellation). */
export function toCancellation(row: OrderRow, users: ReadonlyMap<string, UserSummary>): Cancellation | undefined {
  if (
    row.cancelled_by === null ||
    row.cancelled_at === null ||
    row.previous_status === null ||
    row.late_cancellation === null
  ) {
    return undefined;
  }
  return {
    previousStatus: row.previous_status,
    late: row.late_cancellation,
    ...(row.cancel_reason !== null && { reason: row.cancel_reason }),
    cancelledBy: summaryOf(users, row.cancelled_by),
    cancelledAt: isoDateTime(row.cancelled_at),
  };
}

/**
 * One `Order`. `items` and `history` must belong to this order and already be in response
 * order (OrdersRepository sorts them).
 */
export function toOrder(
  row: OrderRow,
  items: readonly OrderItemRow[],
  history: readonly StatusHistoryRow[],
  users: ReadonlyMap<string, UserSummary>,
): Order {
  const cancellation = toCancellation(row, users);
  return {
    id: row.id,
    orderNumber: Number(row.order_number),
    ...(row.table_label !== null && { tableLabel: row.table_label }),
    ...(row.note !== null && { note: row.note }),
    status: row.status,
    items: items.map(toOrderItem),
    totalPrice: Number(row.total_price),
    createdBy: summaryOf(users, row.created_by),
    createdAt: isoDateTime(row.created_at),
    updatedAt: isoDateTime(row.updated_at),
    ...(row.preparation_started_at !== null && { preparationStartedAt: isoDateTime(row.preparation_started_at) }),
    ...(row.ready_at !== null && { readyAt: isoDateTime(row.ready_at) }),
    ...(cancellation !== undefined && { cancellation }),
    statusHistory: history.map((change) => toStatusChange(change, users)),
  };
}

/** Groups rows by `order_id`, keeping their order. */
export function groupByOrderId<R extends { order_id: string }>(rows: readonly R[]): Map<string, R[]> {
  const groups = new Map<string, R[]>();
  for (const row of rows) {
    const group = groups.get(row.order_id);
    if (group === undefined) {
      groups.set(row.order_id, [row]);
    } else {
      group.push(row);
    }
  }
  return groups;
}

/** `PageMeta` for page `number` of `size` items out of `totalItems`. */
export function toPageMeta(number: number, size: number, totalItems: number): PageMeta {
  return { number, size, totalItems, totalPages: Math.ceil(totalItems / size) };
}
