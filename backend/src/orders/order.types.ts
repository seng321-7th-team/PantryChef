import type { Selectable } from 'kysely';
import type {
  ActiveOrderStatus,
  OrderItemsTable,
  OrderStatus,
  OrderStatusHistoryTable,
  OrdersTable,
} from '../database/database.types';
import type { UserSummary } from '../users/users.service';

// ---------- API shapes (api/openapi.yaml 0.3.0) ----------
// Properties are declared, and built by order.mapper.ts, in the order of the contract schema.
// Optional properties are left out when the column is NULL; the contract has no `null` values.

/** `OrderItem`. */
export interface OrderItem {
  id: string;
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  recipeVersion: number;
  note?: string;
}

/** `StatusChange`. `fromStatus` is missing on the creation entry. */
export interface StatusChange {
  fromStatus?: ActiveOrderStatus;
  toStatus: OrderStatus;
  changedBy: UserSummary;
  changedAt: string;
  reason?: string;
}

/** `Cancellation`. */
export interface Cancellation {
  previousStatus: ActiveOrderStatus;
  late: boolean;
  reason?: string;
  cancelledBy: UserSummary;
  cancelledAt: string;
}

/** `Order`. */
export interface Order {
  id: string;
  orderNumber: number;
  tableLabel?: string;
  note?: string;
  status: OrderStatus;
  items: OrderItem[];
  totalPrice: number;
  createdBy: UserSummary;
  createdAt: string;
  updatedAt: string;
  preparationStartedAt?: string;
  readyAt?: string;
  cancellation?: Cancellation;
  statusHistory: StatusChange[];
}

/** `PageMeta`. */
export interface PageMeta {
  number: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

/** `OrderPage`. */
export interface OrderPage {
  items: Order[];
  page: PageMeta;
}

// ---------- Queries ----------

/** `sort` parameter of `GET /orders`. */
export type OrderSort = 'createdAt' | '-createdAt';

/** Validated parameters of `GET /orders` (ListOrdersQueryDto), with defaults applied. */
export interface OrderListQuery {
  page: number;
  size: number;
  /** Any of these statuses; undefined means every status. */
  status?: OrderStatus[];
  sort: OrderSort;
  createdBy?: string;
  /** Inclusive lower bound on `createdAt`, an RFC 3339 date-time in UTC. */
  from?: string;
  /** Exclusive upper bound on `createdAt`, an RFC 3339 date-time in UTC. */
  to?: string;
}

// ---------- Order creation (POST /orders) ----------

/** One item of a new order, in request order, with the snapshots taken under the locks. */
export interface NewOrderItem {
  menuItemId: string;
  /** `menu_items.name` at the time of ordering. */
  menuItemName: string;
  /** `menu_items.price` at the time of ordering: exact `numeric(12,2)` text. */
  unitPrice: string;
  quantity: number;
  recipeVersion: number;
  note?: string;
}

/** A new `PENDING` order. */
export interface NewOrder {
  createdBy: string;
  tableLabel?: string;
  note?: string;
  /** In request order; item n gets `line_no` n (from 1). */
  items: readonly NewOrderItem[];
}

/** IDs of a new order and of its items, in request order. */
export interface InsertedOrder {
  orderId: string;
  itemIds: string[];
}

/** What one recipe line of one order item needs: `quantityPerPortion × portions`. */
export interface IngredientDemand {
  ingredientId: string;
  /** `recipe_lines.quantity`: exact `numeric` text. */
  quantityPerPortion: string;
  portions: number;
}

/** An ingredient whose total demand exceeds its available stock; exact `numeric` text. */
export interface IngredientShortfall {
  ingredientId: string;
  required: string;
  available: string;
}

// ---------- Status changes (PATCH /orders/{orderId}/status) ----------

/** An order row locked FOR UPDATE for a status change: what the transition rules need. */
export interface LockedOrder {
  id: string;
  /** bigint as text, as pg returns it. */
  order_number: string;
  status: OrderStatus;
}

/**
 * One status change to write: the `orders` columns of the target status and one
 * `order_status_history` row. The caller has checked the transition under the order lock.
 */
export interface OrderStatusChange {
  orderId: string;
  from: ActiveOrderStatus;
  to: Exclude<OrderStatus, 'PENDING'>;
  /** The authenticated user: `order_status_history.changed_by` (and `orders.cancelled_by`). */
  changedBy: string;
  /** `order_status_history.reason` (and `orders.cancel_reason`); NULL when not sent. */
  reason?: string;
  /** The time of the change, as `OrdersRepository.readStatusChangeTime` returned it after the order lock. */
  at: string;
}

// ---------- Rows (snake_case, as pg returns them) ----------

export type OrderRow = Selectable<OrdersTable>;
export type OrderItemRow = Selectable<OrderItemsTable>;
export type StatusHistoryRow = Selectable<OrderStatusHistoryTable>;
