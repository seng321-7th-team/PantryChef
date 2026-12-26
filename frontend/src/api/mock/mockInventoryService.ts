import { ApiProblemError } from '../errors';
import type { InventoryService, ListInventoryQuery, ListMovementsQuery } from '../inventoryService';
import type { RequestOptions } from '../ordersService';
import type { InventoryItem, PageMeta, StockMovement } from '../types';
import { wait } from './wait';

export interface MockInventoryServiceOptions {
  items: InventoryItem[];
  movements?: StockMovement[];
  latencyMs?: number;
}

function invalidSize(query: { page: number; size: number }): ApiProblemError | null {
  if (Number.isInteger(query.page) && query.page >= 1 && Number.isInteger(query.size) && query.size >= 1 && query.size <= 100) {
    return null;
  }
  return new ApiProblemError(400, {
    type: 'about:blank',
    title: 'Validation failed',
    status: 400,
    code: 'VALIDATION_FAILED',
    errors: [{ field: 'size', message: 'page must be at least 1 and size between 1 and 100' }],
  });
}

function pageOf<T>(rows: T[], query: { page: number; size: number }): { items: T[]; page: PageMeta } {
  const start = (query.page - 1) * query.size;
  return {
    items: structuredClone(rows.slice(start, start + query.size)),
    page: {
      number: query.page,
      size: query.size,
      totalItems: rows.length,
      totalPages: Math.ceil(rows.length / query.size),
    },
  };
}

/**
 * In-memory stand-in for `GET /inventory`, `GET /inventory/movements` and the low-stock alerts. It applies the contract's
 * filters (`active`, `lowStock`; movement `ingredientId`, `orderId`, `type`, `from`, `to`) before
 * paging and keeps the rows in the given order; movements are returned newest first. It doesn't model
 * reservations or adjustments, and its answers are not evidence of the real API.
 */
export function createMockInventoryService(options: MockInventoryServiceOptions): InventoryService {
  const items = structuredClone(options.items);
  const movements = structuredClone(options.movements ?? []);
  const latency = options.latencyMs ?? 0;

  return {
    async listInventory(query: ListInventoryQuery, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const invalid = invalidSize(query);
      if (invalid) throw invalid;
      const rows = items.filter(
        (item) =>
          (query.active === undefined || item.ingredientActive === query.active) &&
          (query.lowStock !== true || (item.ingredientActive && item.lowStock)),
      );
      return pageOf(rows, query);
    },

    async listLowStockAlerts(requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const rows = items.filter((item) => item.ingredientActive && item.lowStock).sort((a, b) => a.available - b.available);
      return { items: structuredClone(rows), generatedAt: new Date().toISOString() };
    },

    async listMovements(query: ListMovementsQuery, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const invalid = invalidSize(query);
      if (invalid) throw invalid;
      const from = query.from === undefined ? undefined : Date.parse(query.from);
      const to = query.to === undefined ? undefined : Date.parse(query.to);
      const rows = movements
        .filter(
          (movement) =>
            (query.ingredientId === undefined || movement.ingredientId === query.ingredientId) &&
            (query.orderId === undefined || movement.orderId === query.orderId) &&
            (query.type === undefined || movement.type === query.type) &&
            (from === undefined || Date.parse(movement.createdAt) >= from) &&
            (to === undefined || Date.parse(movement.createdAt) < to),
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return pageOf(rows, query);
    },
  };
}
