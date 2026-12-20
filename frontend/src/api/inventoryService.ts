import type { RequestOptions } from './ordersService';
import type {
  InventoryItemPage,
  LowStockAlertList,
  StockAdjustmentInput,
  StockMovement,
  StockMovementPage,
  StockMovementType,
} from './types';

/**
 * Query of `GET /inventory`. `search` is left out on purpose: the screen has no search field, and
 * how names are compared ignoring case (locale, Turkish I/ı/İ/i) is still open (#140).
 */
export interface ListInventoryQuery {
  page: number;
  size: number;
  /** Absent: active and inactive ingredients (the contract's default). */
  active?: boolean;
  /** `true`: only active ingredients at or below their threshold. */
  lowStock?: boolean;
}

/** Query of `GET /inventory/movements` (newest first). */
export interface ListMovementsQuery {
  page: number;
  size: number;
  ingredientId?: string;
  orderId?: string;
  type?: StockMovementType;
  /** Inclusive date-time with offset. */
  from?: string;
  /** Exclusive date-time with offset. */
  to?: string;
}

/** Stock levels and stock history (manager Inventory screen). Implementations: HTTP adapter and in-memory mock. */
export interface InventoryService {
  listInventory(query: ListInventoryQuery, options?: RequestOptions): Promise<InventoryItemPage>;
  listMovements(query: ListMovementsQuery, options?: RequestOptions): Promise<StockMovementPage>;
  /** `GET /inventory/low-stock-alerts` (MANAGER): all current alerts, independent of paging and filters. */
  listLowStockAlerts(options?: RequestOptions): Promise<LowStockAlertList>;
  /**
   * `POST /inventory/adjustments` (MANAGER): answers with the recorded `ADJUSTMENT` movement. Only the
   * HTTP adapter has it; the in-memory mock doesn't model adjustments, so the screen keeps Adjust
   * disabled when it is missing. The contract has no Idempotency-Key for this request.
   */
  adjustStock?(input: StockAdjustmentInput, options?: RequestOptions): Promise<StockMovement>;
}

/** Only the parameters that are set, in contract order. */
export function inventorySearchParams(query: ListInventoryQuery): URLSearchParams {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  if (query.active !== undefined) params.set('active', String(query.active));
  if (query.lowStock !== undefined) params.set('lowStock', String(query.lowStock));
  return params;
}

export function movementSearchParams(query: ListMovementsQuery): URLSearchParams {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  for (const key of ['ingredientId', 'orderId', 'type', 'from', 'to'] as const) {
    const value = query[key];
    if (value !== undefined) params.set(key, value);
  }
  return params;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The page envelope the screen relies on: `items` is an array and `page` has the four numbers of
 * `PageMeta`. The fields of each item are not checked here.
 */
export function isPageEnvelope(value: unknown): value is { items: unknown[]; page: Record<string, number> } {
  if (!isRecord(value) || !Array.isArray(value.items) || !isRecord(value.page)) return false;
  const page = value.page;
  return ['number', 'size', 'totalItems', 'totalPages'].every((key) => Number.isInteger(page[key]));
}
