import { characterLength, TABLE_LABEL_MAX_LENGTH } from '../orderCreate';
import type { FieldError, MenuItem, Order, OrderCreate, StockShortage } from '../types';
import { sampleWaiter } from './sampleOrders';

// Helpers for the mock POST /orders in mockOrdersService.ts. They check a body against the
// OrderCreate limits and build the created order. Recipes, stock and reservations are not modelled.

export type CreateOrderFault =
  | 'network' // no answer; nothing was created
  | 'network-after-apply' // the order was created, then the answer was lost
  | 'unreadable-after-apply' // the order was created, then the 201 body couldn't be read
  | 'server-error' // 500 INTERNAL_ERROR; nothing was created
  | 'service-unavailable' // 503 SERVICE_UNAVAILABLE; nothing was created
  | 'insufficient-stock' // 409 INSUFFICIENT_STOCK with SAMPLE_SHORTAGES
  | 'menu-item-unavailable'; // 422 MENU_ITEM_UNAVAILABLE

/** The shortage drawn in scr-02b (Minced beef has the id it has in sampleInventory()). */
export const SAMPLE_SHORTAGES: StockShortage[] = [
  {
    ingredientId: '00000000-0000-4000-8000-000000000505',
    ingredientName: 'Minced beef',
    unit: 'g',
    required: 600,
    available: 500,
  },
];

/** Field errors for the OrderCreate limits in api/openapi.yaml, as `422 VALIDATION_FAILED` lists them. */
export function validateOrderCreate(body: OrderCreate): FieldError[] {
  const errors: FieldError[] = [];
  if (body.tableLabel !== undefined && characterLength(body.tableLabel) > TABLE_LABEL_MAX_LENGTH) {
    errors.push({ field: 'tableLabel', message: `must be at most ${TABLE_LABEL_MAX_LENGTH} characters` });
  }
  if (body.note !== undefined && characterLength(body.note) > 500) {
    errors.push({ field: 'note', message: 'must be at most 500 characters' });
  }
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
    errors.push({ field: 'items', message: 'must contain 1 to 50 items' });
    return errors;
  }
  body.items.forEach((line, index) => {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 50) {
      errors.push({ field: `items[${index}].quantity`, message: 'must be an integer from 1 to 50' });
    }
    if (line.note !== undefined && characterLength(line.note) > 200) {
      errors.push({ field: `items[${index}].note`, message: 'must be at most 200 characters' });
    }
  });
  return errors;
}

/** A new PENDING order for a valid body whose menu items are all in `menu`. */
export function buildMockOrder(
  body: OrderCreate,
  menu: ReadonlyMap<string, MenuItem>,
  orderNumber: number,
  at: string,
  createId: () => string,
): Order {
  const items = body.items.map((line) => {
    const item = menu.get(line.menuItemId)!;
    return {
      id: createId(),
      menuItemId: item.id,
      menuItemName: item.name,
      quantity: line.quantity,
      unitPrice: item.price,
      // Recipes are not modelled; every line gets version 1.
      recipeVersion: 1,
      ...(line.note !== undefined ? { note: line.note } : {}),
    };
  });
  // The mock has no session: the sample waiter stands in for the user the server takes from the
  // access token.
  return {
    id: createId(),
    orderNumber,
    ...(body.tableLabel !== undefined ? { tableLabel: body.tableLabel } : {}),
    ...(body.note !== undefined ? { note: body.note } : {}),
    status: 'PENDING',
    items,
    totalPrice: items.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    createdBy: sampleWaiter,
    createdAt: at,
    updatedAt: at,
    statusHistory: [{ toStatus: 'PENDING', changedBy: sampleWaiter, changedAt: at }],
  };
}
