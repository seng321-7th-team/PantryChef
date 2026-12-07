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

// ---------- Rows (snake_case, as pg returns them) ----------

export type OrderRow = Selectable<OrdersTable>;
export type OrderItemRow = Selectable<OrderItemsTable>;
export type StatusHistoryRow = Selectable<OrderStatusHistoryTable>;
