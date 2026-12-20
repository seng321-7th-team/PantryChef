import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import {
  inventorySearchParams,
  isPageEnvelope,
  movementSearchParams,
  type InventoryService,
} from './inventoryService';
import type { InventoryItemPage, LowStockAlertList, StockAdjustmentInput, StockMovement, StockMovementPage } from './types';

const UNITS: ReadonlySet<string> = new Set(['g', 'ml', 'piece']);

/**
 * The fields of the `ADJUSTMENT` movement (contract 0.3.0) that the screen relies on. `ingredientName`
 * and `unit` are not checked here: the form only needs to know the adjustment was recorded and then
 * reads the stock again, so a response without them must not turn a saved adjustment into an unclear
 * result (which invites a second, duplicate adjustment).
 */
function isAdjustmentMovement(value: unknown): value is StockMovement {
  if (typeof value !== 'object' || value === null) return false;
  const movement = value as Record<string, unknown>;
  return (
    typeof movement.id === 'string' &&
    typeof movement.ingredientId === 'string' &&
    movement.type === 'ADJUSTMENT' &&
    typeof movement.quantity === 'number' &&
    typeof movement.onHandAfter === 'number' &&
    typeof movement.reservedAfter === 'number'
  );
}

/**
 * The movements of the History list (contract 0.5.0): each shows the ingredient name and the unit of
 * its own quantities, so both must be there. A server without them is an unexpected response rather
 * than a row with a blank name.
 */
function hasMovementNameAndUnit(item: unknown): boolean {
  if (typeof item !== 'object' || item === null) return false;
  const movement = item as Record<string, unknown>;
  return typeof movement.ingredientName === 'string' && typeof movement.unit === 'string' && UNITS.has(movement.unit);
}

/** The list envelope the banner relies on; each item needs the id and name it shows. */
function isLowStockAlertList(value: unknown): value is LowStockAlertList {
  if (typeof value !== 'object' || value === null) return false;
  const items = (value as Record<string, unknown>).items;
  return (
    Array.isArray(items) &&
    items.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>).ingredientId === 'string' &&
        typeof (item as Record<string, unknown>).ingredientName === 'string',
    )
  );
}

/**
 * `GET /inventory`, `GET /inventory/movements`, `GET /inventory/low-stock-alerts` and
 * `POST /inventory/adjustments` through the shared
 * client, so a session passes the same token, request identity and 401 handling as for the other
 * services.
 */
export function createHttpInventoryService(options: HttpClientOptions): InventoryService {
  const { request } = createHttpClient(options);

  async function page<T>(path: string, signal?: AbortSignal): Promise<T> {
    const body = await request<unknown>(path, { method: 'GET' }, signal);
    if (!isPageEnvelope(body)) throw new UnexpectedResponseError(200, 'Expected a page with items and page metadata');
    return body as T;
  }

  return {
    listInventory(query, requestOptions) {
      return page<InventoryItemPage>(`/inventory?${inventorySearchParams(query).toString()}`, requestOptions?.signal);
    },
    async listMovements(query, requestOptions) {
      const movements = await page<StockMovementPage>(
        `/inventory/movements?${movementSearchParams(query).toString()}`,
        requestOptions?.signal,
      );
      if (!movements.items.every(hasMovementNameAndUnit)) {
        throw new UnexpectedResponseError(200, 'Expected stock movements with the ingredient name and unit');
      }
      return movements;
    },
    async listLowStockAlerts(requestOptions) {
      const body = await request<unknown>('/inventory/low-stock-alerts', { method: 'GET' }, requestOptions?.signal);
      if (!isLowStockAlertList(body)) throw new UnexpectedResponseError(200, 'Expected the list of low-stock alerts');
      return body;
    },
    /**
     * The body has only the fields of `StockAdjustmentInput` (the API rejects any other field with
     * 422); `note` is sent only when it is set. The contract has no Idempotency-Key here, so a `201`
     * whose body isn't the movement is an `UnexpectedResponseError` with status 201, which the form
     * reports as "may have been recorded".
     */
    async adjustStock(input, requestOptions) {
      const body: StockAdjustmentInput = {
        ingredientId: input.ingredientId,
        quantityDelta: input.quantityDelta,
        reason: input.reason,
      };
      if (input.note !== undefined) body.note = input.note;
      const movement = await request<unknown>(
        '/inventory/adjustments',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      if (!isAdjustmentMovement(movement)) throw new UnexpectedResponseError(201, 'Expected the recorded stock movement');
      return movement;
    },
  };
}
