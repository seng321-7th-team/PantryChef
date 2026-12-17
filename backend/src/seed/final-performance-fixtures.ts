import type {
  Ingredient,
  IngredientPage,
} from '../catalog/ingredients/ingredient.types';
import type {
  InventoryItem,
  StockMovementPage,
} from '../inventory/inventory.types';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../database/database.types';
import type { Order } from '../orders/order.types';
import type {
  MenuItem,
  MenuItemPage,
} from '../catalog/menu-items/menu-item.types';
import type { Recipe } from '../catalog/recipes/recipe.types';
import type {
  createApiClient,
} from './final-demo-seed';

/**
 * Reproducible S4-11 performance fixture definitions.
 *
 * Reference orders use a dedicated ingredient to preserve
 * Tomato capacity and existing low-stock verification data.
 */

export const PERFORMANCE_FIXTURE_CONFIG = {
  environment: 'performance',
  database: 'pantrychef_s4_performance',
  referenceOrderCount: 500,
  additionalMenuItemCount: 19,
  tomatoOpeningStock: 540000,
  ingredientName: 'S4 Performance Reference Ingredient',
  ingredientOpeningStock: 100000,
  ingredientUnit: 'g',
  ingredientLowStockThreshold: 200,
  quantityPerPortion: 100,
  menuItemPrice: '80.00',
} as const;

export interface PerformanceMenuItemDefinition {
  name: string;
  price: string;
  quantityPerPortion: number;
}

export function performanceMenuItemDefinitions():
  PerformanceMenuItemDefinition[] {
  const config = PERFORMANCE_FIXTURE_CONFIG;

  return Array.from(
    { length: config.additionalMenuItemCount },
    (_, index) => ({
      name: `S4 Performance Menu ${String(index + 1).padStart(3, '0')}`,
      price: config.menuItemPrice,
      quantityPerPortion: config.quantityPerPortion,
    }),
  );
}

export interface PerformanceCatalogResult {
  ingredientId: string;
  menuItemIds: string[];
}

export async function preparePerformanceCatalog(
  api: Awaited<ReturnType<typeof createApiClient>>,
): Promise<PerformanceCatalogResult> {
  const ingredientId = await preparePerformanceIngredient(api);

  const menuItemIds: string[] = [];

  for (const definition of performanceMenuItemDefinitions()) {
    const query = new URLSearchParams({
      search: definition.name,
      page: '1',
      size: '100',
    });

    const page = await api.get<MenuItemPage>(
      `/menu-items?${query.toString()}`,
    );

    const matches = page.items.filter(
      (item) => item.name === definition.name,
    );

    if (page.page.totalPages > 1 || matches.length > 1) {
      throw new Error(`Ambiguous performance menu: ${definition.name}`);
    }

    const item = matches[0] ?? await api.post<MenuItem>('/menu-items', {
      name: definition.name,
      price: Number(definition.price),
      active: true,
      recipe: {
        lines: [{
          ingredientId,
          quantity: definition.quantityPerPortion,
        }],
      },
    });

    const recipe = await api.get<Recipe>(`/recipes/${item.id}`);

    if (
      item.name !== definition.name ||
      item.price !== Number(definition.price) ||
      !item.active ||
      recipe.menuItemId !== item.id ||
      recipe.version !== 1 ||
      !recipe.current ||
      recipe.lines.length !== 1 ||
      recipe.lines[0]?.ingredientId !== ingredientId ||
      recipe.lines[0]?.quantity !== definition.quantityPerPortion
    ) {
      throw new Error(`Performance menu conflict: ${definition.name}`);
    }

    menuItemIds.push(item.id);
  }

  return { ingredientId, menuItemIds };
}

export interface PerformanceOrderDefinition {
  note: string;
  idempotencyKey: string;
  menuItemId: string;
  quantity: number;
}

export function performanceOrderDefinitions(
  menuItemIds: readonly string[],
): PerformanceOrderDefinition[] {
  const config = PERFORMANCE_FIXTURE_CONFIG;

  if (
    menuItemIds.length !== config.additionalMenuItemCount ||
    new Set(menuItemIds).size !== menuItemIds.length ||
    menuItemIds.some((id) => !id)
  ) {
    throw new Error('Invalid performance menu fixture IDs');
  }

  return Array.from(
    { length: config.referenceOrderCount },
    (_, index) => {
      const number = String(index + 1).padStart(3, '0');

      return {
        note: `S4-PERFORMANCE-REFERENCE-${number}`,
        idempotencyKey: `s4-performance-reference-${number}`,
        menuItemId: menuItemIds[index % menuItemIds.length],
        quantity: 1,
      };
    },
  );
}

export const PERFORMANCE_FIXTURE_LOCK_KEY = 1_346_589_525;

export async function withPerformanceFixtureLock<T>(
  db: Kysely<Database>,
  work: () => Promise<T>,
): Promise<T> {
  return db.connection().execute(async (connection) => {
    const identity = await sql<{ database_name: string }>`
      SELECT current_database() AS database_name
    `.execute(connection);

    if (
      identity.rows[0]?.database_name !==
      PERFORMANCE_FIXTURE_CONFIG.database
    ) {
      throw new Error('Unexpected performance fixture database.');
    }

    await sql`
      SELECT pg_advisory_lock(${PERFORMANCE_FIXTURE_LOCK_KEY}::bigint)
    `.execute(connection);

    try {
      return await work();
    } finally {
      await sql`
        SELECT pg_advisory_unlock(${PERFORMANCE_FIXTURE_LOCK_KEY}::bigint)
      `.execute(connection);
    }
  });
}

type FixtureApi = Awaited<ReturnType<typeof createApiClient>>;

export async function preparePerformanceOrders(
  db: Kysely<Database>,
  waiter: FixtureApi,
  chef: FixtureApi,
  menuItemIds: readonly string[],
): Promise<string[]> {
  const identity = await sql<{ database_name: string }>`
    SELECT current_database() AS database_name
  `.execute(db);

  if (
    identity.rows[0]?.database_name !==
    PERFORMANCE_FIXTURE_CONFIG.database
  ) {
    throw new Error('Unexpected performance fixture database.');
  }

  const definitions = performanceOrderDefinitions(menuItemIds);
  const ids: string[] = [];

  const waiterUser = await db
    .selectFrom('users')
    .select(['id', 'role', 'active'])
    .where('username', '=', 'demo_waiter')
    .executeTakeFirstOrThrow();

  if (waiterUser.role !== 'WAITER' || !waiterUser.active) {
    throw new Error('Invalid performance waiter account.');
  }

  for (const definition of definitions) {
    const existing = await db
      .selectFrom('orders')
      .selectAll()
      .where('note', '=', definition.note)
      .execute();

    if (existing.length > 1) {
      throw new Error(`Duplicate fixture: ${definition.note}`);
    }

    let orderId = existing[0]?.id;

    if (!orderId) {
      const order = await waiter.post<Order>(
        '/orders',
        {
          note: definition.note,
          items: [{
            menuItemId: definition.menuItemId,
            quantity: definition.quantity,
          }],
        },
        definition.idempotencyKey,
      );

      orderId = order.id;
    }

    const order = await db
      .selectFrom('orders')
      .selectAll()
      .where('id', '=', orderId)
      .executeTakeFirstOrThrow();

    const items = await db
      .selectFrom('order_items')
      .selectAll()
      .where('order_id', '=', orderId)
      .execute();

    if (
      order.note !== definition.note ||
      order.created_by !== waiterUser.id ||
      Number(order.total_price) !==
        Number(PERFORMANCE_FIXTURE_CONFIG.menuItemPrice) ||
      items.length !== 1 ||
      items[0]?.menu_item_id !== definition.menuItemId ||
      items[0]?.quantity !== definition.quantity ||
      items[0]?.recipe_version !== 1 ||
      Number(items[0]?.unit_price) !==
        Number(PERFORMANCE_FIXTURE_CONFIG.menuItemPrice) ||
      order.status === 'CANCELLED'
    ) {
      throw new Error(`Order fixture conflict: ${definition.note}`);
    }

    let status: Order['status'] = order.status;

    if (status === 'PENDING') {
      const updated = await chef.patch<Order>(
        `/orders/${orderId}/status`,
        { status: 'PREPARING' },
      );

      status = updated.status;

      if (status !== 'PREPARING') {
        throw new Error(`Preparation failed: ${definition.note}`);
      }
    }

    if (status === 'PREPARING') {
      const updated = await chef.patch<Order>(
        `/orders/${orderId}/status`,
        { status: 'READY' },
      );

      status = updated.status;
    }

    if (status !== 'READY') {
      throw new Error(`Unexpected fixture status: ${definition.note}`);
    }

    ids.push(orderId);
  }

  if (new Set(ids).size !== definitions.length) {
    throw new Error('Performance order fixture count mismatch.');
  }

  return ids;
}

export async function preparePerformanceIngredient(
  api: FixtureApi,
): Promise<string> {
  const config = PERFORMANCE_FIXTURE_CONFIG;

  const query = new URLSearchParams({
    search: config.ingredientName,
    page: '1',
    size: '100',
  });

  const page = await api.get<IngredientPage>(
    `/ingredients?${query.toString()}`,
  );

  const matches = page.items.filter(
    (item) =>
      item.name.toLowerCase() ===
      config.ingredientName.toLowerCase(),
  );

  if (page.page.totalPages > 1 || matches.length > 1) {
    throw new Error('Ambiguous performance ingredient.');
  }

  const ingredient = matches[0] ??
    await api.post<Ingredient>('/ingredients', {
      name: config.ingredientName,
      unit: config.ingredientUnit,
      lowStockThreshold: config.ingredientLowStockThreshold,
    });

  if (
    ingredient.name !== config.ingredientName ||
    ingredient.unit !== config.ingredientUnit ||
    ingredient.lowStockThreshold !==
      config.ingredientLowStockThreshold ||
    !ingredient.active
  ) {
    throw new Error('Performance ingredient definition conflict.');
  }

  const stockPath = `/ingredients/${ingredient.id}/stock`;
  const movementPath =
    `/inventory/movements?ingredientId=${ingredient.id}&page=1&size=100`;

  const stock = await api.get<InventoryItem>(stockPath);
  const movements = await api.get<StockMovementPage>(movementPath);

  if (
    stock.onHand === 0 &&
    stock.reserved === 0 &&
    stock.available === 0 &&
    movements.page.totalItems === 0
  ) {
    await api.post('/inventory/adjustments', {
      ingredientId: ingredient.id,
      quantityDelta: config.ingredientOpeningStock,
      reason: 'INITIAL_STOCK',
      note: 'Final Sprint performance fixture opening stock',
    });
  }

  return ingredient.id;
}

export async function verifyPerformanceDataset(
  db: Kysely<Database>,
  ingredientId: string,
  orderIds: readonly string[],
): Promise<void> {
  const config = PERFORMANCE_FIXTURE_CONFIG;

  if (
    orderIds.length !== config.referenceOrderCount ||
    new Set(orderIds).size !== config.referenceOrderCount
  ) {
    throw new Error('Performance reference order count mismatch.');
  }

  const orders = await db
    .selectFrom('orders')
    .select(['id', 'status', 'note'])
    .where('note', 'like', 'S4-PERFORMANCE-REFERENCE-%')
    .execute();

  const expectedIds = new Set(orderIds);

  if (
    orders.length !== config.referenceOrderCount ||
    orders.some((order) =>
      order.status !== 'READY' ||
      !expectedIds.has(order.id)
    )
  ) {
    throw new Error('Performance reference order verification failed.');
  }

  const reservations = await db
    .selectFrom('reservations')
    .selectAll()
    .where('ingredient_id', '=', ingredientId)
    .execute();

  if (
    reservations.length !== config.referenceOrderCount ||
    new Set(reservations.map((row) => row.order_id)).size !==
      config.referenceOrderCount ||
    reservations.some((row) =>
      !expectedIds.has(row.order_id) ||
      row.status !== 'CONSUMED' ||
      Number(row.quantity) !== config.quantityPerPortion
    )
  ) {
    throw new Error('Performance reservation verification failed.');
  }

  const expectedRemainingStock =
    config.ingredientOpeningStock -
    config.referenceOrderCount * config.quantityPerPortion;

  const stock = await db
    .selectFrom('inventory')
    .selectAll()
    .where('ingredient_id', '=', ingredientId)
    .executeTakeFirstOrThrow();

  if (
    Number(stock.on_hand) !== expectedRemainingStock ||
    Number(stock.reserved) !== 0 ||
    Number(stock.available) !== expectedRemainingStock
  ) {
    throw new Error('Performance final stock verification failed.');
  }

  const movements = await db
    .selectFrom('stock_movements')
    .selectAll()
    .where('ingredient_id', '=', ingredientId)
    .execute();

  const opening = movements.filter(
    (row) => row.type === 'ADJUSTMENT',
  );

  const reserved = movements.filter(
    (row) => row.type === 'RESERVE',
  );

  const consumed = movements.filter(
    (row) => row.type === 'CONSUME',
  );

  if (
    opening.length !== 1 ||
    opening[0]?.reason !== 'INITIAL_STOCK' ||
    Number(opening[0]?.quantity) !==
      config.ingredientOpeningStock ||
    reserved.length !== config.referenceOrderCount ||
    consumed.length !== config.referenceOrderCount ||
    movements.length !== 1 + 2 * config.referenceOrderCount
  ) {
    throw new Error('Performance stock movement verification failed.');
  }

  for (const rows of [reserved, consumed]) {
    if (
      new Set(rows.map((row) => row.order_id)).size !==
        config.referenceOrderCount ||
      rows.some((row) =>
        row.order_id === null ||
        !expectedIds.has(row.order_id) ||
        Math.abs(Number(row.quantity)) !== config.quantityPerPortion
      )
    ) {
      throw new Error('Performance order movement conflict.');
    }
  }

  console.log(`PASS | Reference orders: ${orders.length}`);
  console.log(`PASS | Consumed reservations: ${reservations.length}`);
  console.log(`PASS | Remaining stock: ${expectedRemainingStock} g`);
  console.log(`PASS | Stock movements: ${movements.length}`);
}
