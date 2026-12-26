import type { ColumnType, Generated, GeneratedAlways } from 'kysely';

/**
 * Kysely table types for the schema in docs/architecture/database-schema.md §5, created by
 * migrations/202612011200_initial_schema.ts. Update this file together with every migration
 * that changes a table (ADR-012).
 *
 * Column names stay in snake_case, exactly as in the database. Repositories return snake_case
 * rows; each module's mapper turns them into the camelCase API shape (see backend/README.md).
 *
 * How `pg` returns values:
 * - `numeric` and `bigint` come back as strings, so the select type is `string`. Inserts and
 *   updates also accept a number.
 * - `integer` and `smallint` come back as numbers.
 * - `timestamptz` comes back as a `Date`; inserts and updates accept a `Date` or an ISO string.
 * - `jsonb` comes back parsed; `bytea` comes back as a `Buffer`.
 */

// ---------- Column helpers ----------

/** `numeric NOT NULL` without a default. */
type Numeric = ColumnType<string, string | number, string | number>;
/** `numeric NOT NULL DEFAULT ...`: optional on insert. */
type NumericWithDefault = ColumnType<string, string | number | undefined, string | number>;
/** `timestamptz NOT NULL DEFAULT now()`: optional on insert. */
type CreatedTimestamp = ColumnType<Date, Date | string | undefined, Date | string>;
/** Nullable `timestamptz`. */
type NullableTimestamp = ColumnType<Date | null, Date | string | null, Date | string | null>;

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

// ---------- Enumerations (CHECK lists in §5, enums in api/openapi.yaml) ----------

export type Role = 'WAITER' | 'CHEF' | 'MANAGER';
export type Permission = 'ORDER_LATE_CANCEL';
export type Unit = 'g' | 'ml' | 'piece';
export type OrderStatus = 'PENDING' | 'PREPARING' | 'READY' | 'CANCELLED';
/** Every status except CANCELLED: the status before a change or before a cancellation. */
export type ActiveOrderStatus = Exclude<OrderStatus, 'CANCELLED'>;
export type ReservationStatus = 'ACTIVE' | 'CONSUMED' | 'RELEASED';
export type StockMovementType = 'RESERVE' | 'RELEASE' | 'CONSUME' | 'ADJUSTMENT';
export type StockAdjustmentReason =
  | 'INITIAL_STOCK'
  | 'PURCHASE_RECEIVED'
  | 'PHYSICAL_COUNT_CORRECTION'
  | 'WASTE'
  | 'LATE_CANCELLATION_CORRECTION'
  | 'OTHER';
export type AuditAction =
  | 'ORDER_CANCELLED'
  | 'ORDER_LATE_CANCELLED'
  | 'STOCK_ADJUSTED'
  | 'RECIPE_UPDATED'
  | 'USER_PERMISSIONS_CHANGED'
  | 'USER_STATUS_CHANGED'
  | 'INGREDIENT_DEACTIVATED'
  | 'INGREDIENT_REACTIVATED';
export type AuditEntityType = 'ORDER' | 'INGREDIENT' | 'MENU_ITEM' | 'USER';
export type IdempotencyState = 'IN_PROGRESS' | 'COMPLETED';

// ---------- Tables ----------

export interface UsersTable {
  id: Generated<string>;
  username: string;
  full_name: string;
  password_hash: string;
  role: Role;
  active: Generated<boolean>;
  created_at: CreatedTimestamp;
}

export interface UserPermissionsTable {
  user_id: string;
  permission: Permission;
}

export interface MenuItemsTable {
  id: Generated<string>;
  name: string;
  description: string | null;
  /** numeric(12,2) */
  price: Numeric;
  active: Generated<boolean>;
  created_at: CreatedTimestamp;
  updated_at: CreatedTimestamp;
}

export interface IngredientsTable {
  id: Generated<string>;
  name: string;
  unit: Unit;
  low_stock_threshold: Numeric;
  active: Generated<boolean>;
  created_at: CreatedTimestamp;
  updated_at: CreatedTimestamp;
}

export interface InventoryTable {
  ingredient_id: string;
  on_hand: NumericWithDefault;
  reserved: NumericWithDefault;
  /** Stored generated column `on_hand - reserved`: read-only, never written. */
  available: GeneratedAlways<string>;
  updated_at: CreatedTimestamp;
}

export interface RecipesTable {
  menu_item_id: string;
  version: number;
  is_current: boolean;
  updated_by: string;
  updated_at: CreatedTimestamp;
}

export interface RecipeLinesTable {
  menu_item_id: string;
  recipe_version: number;
  ingredient_id: string;
  quantity: Numeric;
}

export interface OrdersTable {
  id: Generated<string>;
  /** bigint identity (GENERATED ALWAYS): read-only, returned as a string. */
  order_number: GeneratedAlways<string>;
  status: OrderStatus;
  table_label: string | null;
  note: string | null;
  /** numeric(12,2) */
  total_price: Numeric;
  created_by: string;
  created_at: CreatedTimestamp;
  updated_at: CreatedTimestamp;
  preparation_started_at: NullableTimestamp;
  ready_at: NullableTimestamp;
  cancelled_by: string | null;
  cancelled_at: NullableTimestamp;
  cancel_reason: string | null;
  previous_status: ActiveOrderStatus | null;
  late_cancellation: boolean | null;
}

export interface OrderItemsTable {
  id: Generated<string>;
  order_id: string;
  menu_item_id: string;
  recipe_version: number;
  menu_item_name_snapshot: string;
  quantity: number;
  /** numeric(12,2) */
  unit_price: Numeric;
  note: string | null;
  /** smallint: position in the `POST /orders` request, from 1, unique per order (migration 202612040640_order_items_line_no). */
  line_no: number;
}

export interface ReservationsTable {
  id: Generated<string>;
  order_id: string;
  order_item_id: string;
  ingredient_id: string;
  ingredient_name_snapshot: string;
  unit_snapshot: Unit;
  quantity: Numeric;
  status: ReservationStatus;
  created_at: CreatedTimestamp;
  resolved_at: NullableTimestamp;
}

export interface OrderStatusHistoryTable {
  id: Generated<string>;
  order_id: string;
  from_status: ActiveOrderStatus | null;
  to_status: OrderStatus;
  changed_by: string;
  changed_at: CreatedTimestamp;
  reason: string | null;
}

export interface StockMovementsTable {
  id: Generated<string>;
  ingredient_id: string;
  order_id: string | null;
  reservation_id: string | null;
  type: StockMovementType;
  /** Unit of the quantities below at the time of the movement; later unit changes do not touch it. */
  unit_snapshot: Unit;
  quantity: Numeric;
  on_hand_after: Numeric;
  reserved_after: Numeric;
  reason: StockAdjustmentReason | null;
  note: string | null;
  performed_by: string;
  created_at: CreatedTimestamp;
}

export interface AuditLogsTable {
  id: Generated<string>;
  action: AuditAction;
  actor_id: string;
  entity_type: AuditEntityType;
  entity_id: string;
  previous_status: OrderStatus | null;
  reason: string | null;
  /** jsonb object, defaults to `{}`. */
  details: ColumnType<JsonObject, JsonObject | undefined, JsonObject>;
  occurred_at: CreatedTimestamp;
}

export interface IdempotencyRecordsTable {
  user_id: string;
  operation_scope: string;
  idempotency_key: string;
  request_hash: Buffer;
  state: IdempotencyState;
  /** smallint */
  response_status: number | null;
  response_body: JsonValue | null;
  response_headers: JsonObject | null;
  created_at: CreatedTimestamp;
  completed_at: NullableTimestamp;
}

/** One property per table, keyed by the table name. */
export interface Database {
  users: UsersTable;
  user_permissions: UserPermissionsTable;
  menu_items: MenuItemsTable;
  ingredients: IngredientsTable;
  inventory: InventoryTable;
  recipes: RecipesTable;
  recipe_lines: RecipeLinesTable;
  orders: OrdersTable;
  order_items: OrderItemsTable;
  reservations: ReservationsTable;
  order_status_history: OrderStatusHistoryTable;
  stock_movements: StockMovementsTable;
  audit_logs: AuditLogsTable;
  idempotency_records: IdempotencyRecordsTable;
}
