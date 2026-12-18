// Subset of api/openapi.yaml used by this frontend.
// Compared field by field with api/openapi.yaml 0.2.1 on develop (7270d63). The order schemas below
// are used by the kitchen board requests (GET /orders, PATCH /orders/{orderId}/status). `OrderCreate`
// and `OrderItemInput` (POST /orders) were compared with develop b940b91; only the mock sends them so far
// (#156). The schemas in
// the "Sample-data screens" section only type the read-only sample data of the waiter and manager
// screens; no request for them exists in this build. `IngredientCreate` and `Ingredient` were added
// from api/openapi.yaml 0.2.1 on develop (ad4a654) for the mock New ingredient form.

export type OrderStatus = 'PENDING' | 'PREPARING' | 'READY' | 'CANCELLED';

export type Unit = 'g' | 'ml' | 'piece';

export interface UserSummary {
  id: string;
  username: string;
  fullName: string;
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  recipeVersion: number;
  note?: string;
}

export interface StatusChange {
  fromStatus?: OrderStatus;
  toStatus: OrderStatus;
  changedBy: UserSummary;
  changedAt: string;
  reason?: string;
}

export interface Cancellation {
  previousStatus: OrderStatus;
  late: boolean;
  reason?: string;
  cancelledBy: UserSummary;
  cancelledAt: string;
}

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
  statusHistory: StatusChange[];
  cancellation?: Cancellation;
}

export interface PageMeta {
  number: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface OrderPage {
  items: Order[];
  page: PageMeta;
}

/** Target statuses that the kitchen board requests. CANCELLED is not offered on this screen. */
export type KitchenTargetStatus = 'PREPARING' | 'READY';

export interface OrderStatusUpdate {
  status: 'PREPARING' | 'READY' | 'CANCELLED';
  reason?: string;
}

/** Query of `GET /orders` (contract 0.3.0). The server applies every filter before paging. */
export interface ListOrdersQuery {
  /**
   * One status, or several (sent as a repeated `status` parameter). Left out, orders of every
   * status are returned. A list must not be empty: the adapters reject it instead of sending
   * no filter.
   */
  status?: OrderStatus | readonly OrderStatus[];
  sort: 'createdAt' | '-createdAt';
  page: number;
  size: number;
  /** Only orders created by this user (`Order.createdBy.id`), for example the id from `GET /auth/me`. */
  createdBy?: string;
  /** Orders created at or after this time (RFC 3339 date-time with an offset). */
  from?: string;
  /** Orders created before this time (RFC 3339 date-time with an offset). */
  to?: string;
}

/** `OrderItemInput`: one line of a new order. */
export interface OrderItemInput {
  menuItemId: string;
  /** 1–50. */
  quantity: number;
  /** Note for the kitchen, at most 200 characters. */
  note?: string;
}

/** `OrderCreate`: request body of `POST /orders`. */
export interface OrderCreate {
  /** Free-text table or seat label, at most 20 characters (#156). */
  tableLabel?: string;
  /** At most 500 characters. */
  note?: string;
  /** 1–50 lines. */
  items: OrderItemInput[];
}

export interface FieldError {
  field: string;
  message: string;
}

/** One short ingredient in a `409 INSUFFICIENT_STOCK` answer. */
export interface StockShortage {
  ingredientId: string;
  ingredientName: string;
  unit: Unit;
  required: number;
  available: number;
}

/**
 * RFC 9457 Problem Details with the PantryChef `code` extension. `code` is an `ErrorCode` value in
 * the contract; it is kept as a string so that an unknown code is still shown instead of dropped.
 */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  instance?: string;
  traceId?: string;
  errors?: FieldError[];
  shortages?: StockShortage[];
}

// ---------------------------------------------------------------------------------------------
// Ingredients (POST /ingredients). In this build only the mock ingredients service uses them.

/** `IngredientCreate`: request body of `POST /ingredients`. */
export interface IngredientCreate {
  /**
   * 1–100 characters in the contract. The server trims it first and the length applies to the
   * trimmed name (#135; contract text proposed for 0.3.0 in #158). Case is kept (CR3-17 open).
   */
  name: string;
  unit: Unit;
  /** At least 0 in the contract. An alert is raised when `available` is at or below this value. */
  lowStockThreshold: number;
}

/** `Ingredient`: response of `POST /ingredients` (201). The stock record starts with onHand 0 and reserved 0. */
/**
 * `IngredientUpdate`: body of `PUT /ingredients/{ingredientId}`, every field required. The server
 * trims the name; the unit can't change while the ingredient has stock or active reservations
 * (`409 RESOURCE_IN_USE`); `active: false` has the same effect as `DELETE`.
 */
export interface IngredientUpdate {
  name: string;
  unit: Unit;
  lowStockThreshold: number;
  active: boolean;
}

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  lowStockThreshold: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Authentication (POST /auth/login, GET /auth/me), from api/openapi.yaml 0.2.1 on develop (bbc5579).
// GET /auth/me returns `User` (below).

/** `LoginRequest`: username 3–50 characters, password 8–128 characters in the contract. */
export interface LoginRequest {
  username: string;
  password: string;
}

/** `TokenResponse`: answer of a successful `POST /auth/login`. */
export interface TokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  /** Lifetime of the token in seconds. */
  expiresIn: number;
  user: User;
}

// ---------------------------------------------------------------------------------------------
// Sample-data screens (waiter and manager). Same field names and required fields as API 0.2.1.

export type Role = 'WAITER' | 'CHEF' | 'MANAGER';

export type Permission = 'ORDER_LATE_CANCEL';

export interface User {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  permissions: Permission[];
  active: boolean;
  createdAt: string;
}

/** `UserPage`: response of `GET /users`, ordered by `username`. */
export interface UserPage {
  items: User[];
  page: PageMeta;
}

/** Body of `PUT /users/{userId}`: at least one field; `permissions` replaces the whole list. */
export interface UserUpdate {
  active?: boolean;
  permissions?: Permission[];
}

export interface MenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  active: boolean;
  availablePortions: number;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeLine {
  ingredientId: string;
  ingredientName: string;
  unit: Unit;
  quantity: number;
}

export interface Recipe {
  menuItemId: string;
  menuItemName: string;
  version: number;
  current: boolean;
  updatedBy?: UserSummary;
  lines: RecipeLine[];
  updatedAt: string;
}

/** `RecipeLineInput`: one line of a new recipe version (contract 0.3.0). */
export interface RecipeLineInput {
  ingredientId: string;
  /** Quantity per portion in the ingredient's unit; greater than 0. */
  quantity: number;
}

/** `RecipeInput`: request body of `PUT /recipes/{menuItemId}`. At least one line, each ingredient once. */
export interface RecipeInput {
  lines: RecipeLineInput[];
}

/**
 * `MenuItemCreate`: body of `POST /menu-items`. The server trims the name (1–100 characters after
 * trimming); the description is at most 500 characters; the price is 0–9999999999.99 TRY in steps of
 * 0.01. The recipe starts at version 1. Names don't have to be unique.
 */
export interface MenuItemCreate {
  name: string;
  description?: string;
  price: number;
  active?: boolean;
  recipe: RecipeInput;
}

/**
 * `MenuItemUpdate`: body of `PUT /menu-items/{menuItemId}`. A full replace of name, price and
 * `active`; a description that is left out stays as it is. `active: false` archives the item
 * (`409 RESOURCE_IN_USE` while it is in a `PENDING` or `PREPARING` order), `true` restores it.
 */
export interface MenuItemUpdate {
  name: string;
  description?: string;
  price: number;
  active: boolean;
}

/** `RecipePage`: response of `GET /recipes` (current versions) and `GET /recipes/{menuItemId}/versions`. */
export interface RecipePage {
  items: Recipe[];
  page: PageMeta;
}

export interface InventoryItem {
  ingredientId: string;
  ingredientName: string;
  ingredientActive: boolean;
  unit: Unit;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  /** `true` when the ingredient is active and `available <= lowStockThreshold`. */
  lowStock: boolean;
  updatedAt: string;
}

/** `InventoryItemPage`: response of `GET /inventory`. */
export interface InventoryItemPage {
  items: InventoryItem[];
  page: PageMeta;
}

/** `LowStockAlertList`: response of `GET /inventory/low-stock-alerts`, not paged. */
export interface LowStockAlertList {
  /** Every active ingredient at or below its threshold, lowest available first. */
  items: InventoryItem[];
  generatedAt: string;
}

/** `StockMovementType` in api/openapi.yaml. */
export type StockMovementType = 'RESERVE' | 'RELEASE' | 'CONSUME' | 'ADJUSTMENT';

/** `StockAdjustmentReason` in api/openapi.yaml. */
export type StockAdjustmentReason =
  | 'INITIAL_STOCK'
  | 'PURCHASE_RECEIVED'
  | 'PHYSICAL_COUNT_CORRECTION'
  | 'WASTE'
  | 'LATE_CANCELLATION_CORRECTION'
  | 'OTHER';

/** `StockAdjustmentInput`: body of `POST /inventory/adjustments`. */
export interface StockAdjustmentInput {
  ingredientId: string;
  /** Positive adds stock, negative removes it; never 0. Must be positive for `INITIAL_STOCK`. */
  quantityDelta: number;
  reason: StockAdjustmentReason;
  /** At most 500 characters. Left out when empty (the contract type is string, not null). */
  note?: string;
}

/** `StockMovement`: one immutable entry of the stock history. */
export interface StockMovement {
  id: string;
  ingredientId: string;
  /** Current name of the ingredient: after a rename, older movements show the new name (contract 0.5.0). */
  ingredientName: string;
  /** Unit of `quantity`, `onHandAfter` and `reservedAfter` when the movement was recorded (contract 0.5.0). */
  unit: Unit;
  type: StockMovementType;
  /** Signed; never 0. */
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  /** Set for RESERVE, RELEASE and CONSUME. */
  orderId?: string;
  reservationId?: string;
  /** Set only for ADJUSTMENT. */
  reason?: StockAdjustmentReason;
  note?: string;
  performedBy: UserSummary;
  createdAt: string;
}

/** `StockMovementPage`: response of `GET /inventory/movements`, newest first. */
export interface StockMovementPage {
  items: StockMovement[];
  page: PageMeta;
}

export type AuditAction =
  | 'ORDER_CANCELLED'
  | 'ORDER_LATE_CANCELLED'
  | 'STOCK_ADJUSTED'
  | 'RECIPE_UPDATED'
  | 'USER_PERMISSIONS_CHANGED'
  | 'USER_STATUS_CHANGED'
  | 'INGREDIENT_DEACTIVATED'
  | 'INGREDIENT_REACTIVATED';

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  actor: UserSummary;
  entityType: 'ORDER' | 'INGREDIENT' | 'MENU_ITEM' | 'USER';
  entityId: string;
  previousStatus?: OrderStatus;
  reason?: string;
  /** Free-form object in the contract; its keys are not specified. */
  details?: Record<string, unknown>;
  occurredAt: string;
}

/** `AuditLogPage`: response of `GET /audit-logs`, newest first. */
export interface AuditLogPage {
  items: AuditLogEntry[];
  page: PageMeta;
}
