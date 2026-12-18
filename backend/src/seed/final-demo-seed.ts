import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { sql } from 'kysely';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import type { TokenResponse } from '../auth/auth.service';
import type {
  Ingredient,
  IngredientPage,
} from '../catalog/ingredients/ingredient.types';
import { DatabaseService } from '../database/database.service';
import { MigrationRunner } from '../database/migrator';
import { InventoryService } from '../inventory/inventory.service';
import type {
  InventoryItem,
  StockMovementPage,
} from '../inventory/inventory.types';
import { RecipesService } from '../catalog/recipes/recipes.service';
import { seedDemoData } from './seed';
import {
  FINAL_INGREDIENT_UNIT,
  FINAL_LOW_STOCK_COUNT,
  FINAL_LOW_STOCK_THRESHOLD,
  finalIngredientDefinitions,
  type DemoIngredientDefinition,
} from './final-ingredient-definitions';

export type { DemoIngredientDefinition } from './final-ingredient-definitions';
import { prepareFinalStaffFixtures } from './final-staff-fixtures';
import {
  preparePerformanceCatalog,
  preparePerformanceOrders,
  verifyPerformanceDataset,
  withPerformanceFixtureLock,
} from './final-performance-fixtures';

export const FINAL_ENVIRONMENTS = {
  jury: 'pantrychef_s4_jury_demo',
  e2e: 'pantrychef_s4_e2e',
  performance: 'pantrychef_s4_performance',
} as const;

export type FinalEnvironment = keyof typeof FINAL_ENVIRONMENTS;

export function demoIngredientDefinitions(): DemoIngredientDefinition[] {
  return finalIngredientDefinitions('S4 Demo');
}

export function requireFinalEnvironment(
  value: string | undefined,
): FinalEnvironment {
  if (value === 'jury' || value === 'e2e' || value === 'performance') {
    return value;
  }

  throw new Error(
    'FINAL_FIXTURE_ENV must be jury, e2e or performance.',
  );
}

export function assertFinalDatabase(
  environment: FinalEnvironment,
  actualDatabase: string,
): void {
  if (actualDatabase !== FINAL_ENVIRONMENTS[environment]) {
    throw new Error(
      `Unexpected database for Final fixture environment: ${environment}.`,
    );
  }
}

interface ApiClient {
  get<T>(path: string): Promise<T>;
  post<T>(
    path: string,
    body: object,
    idempotencyKey?: string,
  ): Promise<T>;
  patch<T>(path: string, body: object): Promise<T>;
  deactivate(id: string): Promise<Ingredient>;
}

async function jsonRequest<T>(
  base: string,
  path: string,
  method: string,
  token?: string,
  body?: object,
  idempotencyKey?: string,
): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(idempotencyKey ? {
        'Idempotency-Key': idempotencyKey,
      } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });

  if (!response.ok) {
    throw new Error(
      `${method} ${path}: HTTP ${response.status}`,
    );
  }

  return (await response.json()) as T;
}

export async function createApiClient(
  base: string,
  password: string,
  role: 'MANAGER' | 'WAITER' | 'CHEF' = 'MANAGER',
): Promise<ApiClient> {
  const username = {
    MANAGER: 'demo_manager',
    WAITER: 'demo_waiter',
    CHEF: 'demo_chef',
  }[role];

  const authenticate = () => jsonRequest<TokenResponse>(
    base,
    '/auth/login',
    'POST',
    undefined,
    { username, password },
  );

  let token = '';
  let refreshAt = 0;

  async function getToken(): Promise<string> {
    if (!token || Date.now() >= refreshAt) {
      const login = await authenticate();

      if (
        login.user.role !== role ||
        login.user.username !== username ||
        !login.accessToken ||
        !Number.isFinite(login.expiresIn) ||
        login.expiresIn <= 0
      ) {
        throw new Error(`Demo ${role} authentication failed.`);
      }

      token = login.accessToken;
      refreshAt = Date.now() +
        Math.max(0, login.expiresIn * 1000 - 30000);
    }

    return token;
  }

  await getToken();

  return {
    get: async <T>(path: string) =>
      jsonRequest<T>(base, path, 'GET', await getToken()),

    post: async <T>(
      path: string,
      body: object,
      idempotencyKey?: string,
    ) =>
      jsonRequest<T>(
        base, path, 'POST', await getToken(), body, idempotencyKey,
      ),

    patch: async <T>(path: string, body: object) =>
      jsonRequest<T>(base, path, 'PATCH', await getToken(), body),

    deactivate: async (id: string) =>
      jsonRequest<Ingredient>(
        base,
        `/ingredients/${id}`,
        'DELETE',
        await getToken(),
      ),
  };
}

export interface FinalDemoSeedResult {
  lowStockIds: string[];
  sufficientStockId: string;
  inactiveLowStockId: string;
}

export async function prepareIngredient(
  api: ApiClient,
  definition: DemoIngredientDefinition,
): Promise<string> {
  const query = new URLSearchParams({
    search: definition.name,
    page: '1',
    size: '100',
  });

  const page = await api.get<IngredientPage>(
    `/ingredients?${query.toString()}`,
  );

  if (page.page.totalPages > 1) {
    throw new Error(`Ambiguous fixture lookup: ${definition.name}`);
  }

  let ingredient = page.items.find(
    (item) => item.name.toLowerCase() === definition.name.toLowerCase(),
  );

  const created = ingredient === undefined;

  if (!ingredient) {
    ingredient = await api.post<Ingredient>('/ingredients', {
      name: definition.name,
      unit: FINAL_INGREDIENT_UNIT,
      lowStockThreshold: FINAL_LOW_STOCK_THRESHOLD,
    });
  }

  if (
    ingredient.name !== definition.name ||
    ingredient.unit !== FINAL_INGREDIENT_UNIT ||
    ingredient.lowStockThreshold !== FINAL_LOW_STOCK_THRESHOLD ||
    (!created && ingredient.active !== definition.active)
  ) {
    throw new Error(`Fixture definition conflict: ${definition.name}`);
  }

  const stockPath = `/ingredients/${ingredient.id}/stock`;
  let stock = await api.get<InventoryItem>(stockPath);

  if (created && definition.onHand > 0) {
    if (stock.onHand !== 0 || stock.reserved !== 0) {
      throw new Error(`Unexpected opening stock: ${definition.name}`);
    }

    await api.post('/inventory/adjustments', {
      ingredientId: ingredient.id,
      quantityDelta: definition.onHand,
      reason: 'INITIAL_STOCK',
      note: 'Final Sprint demo fixture opening stock',
    });
  }

  if (created && !definition.active) {
    await api.deactivate(ingredient.id);
  }

  stock = await api.get<InventoryItem>(stockPath);

  if (
    stock.onHand !== definition.onHand ||
    stock.reserved !== 0 ||
    stock.available !== definition.onHand ||
    stock.ingredientActive !== definition.active
  ) {
    throw new Error(`Fixture inventory conflict: ${definition.name}`);
  }

  if (definition.onHand > 0) {
    const movements = await api.get<StockMovementPage>(
      `/inventory/movements?ingredientId=${ingredient.id}&page=1&size=100`,
    );

    if (
      movements.page.totalItems !== 1 ||
      movements.items[0]?.reason !== 'INITIAL_STOCK' ||
      movements.items[0]?.quantity !== definition.onHand
    ) {
      throw new Error(`Fixture movement conflict: ${definition.name}`);
    }
  }

  return ingredient.id;
}

export async function prepareFinalDemoData(
  base: string,
  password: string,
): Promise<FinalDemoSeedResult> {
  const api = await createApiClient(base, password);

  const ids: string[] = [];

  for (const definition of demoIngredientDefinitions()) {
    ids.push(await prepareIngredient(api, definition));
  }

  return {
    lowStockIds: ids.slice(0, FINAL_LOW_STOCK_COUNT),
    sufficientStockId: ids[FINAL_LOW_STOCK_COUNT],
    inactiveLowStockId: ids[FINAL_LOW_STOCK_COUNT + 1],
  };
}

export async function prepareTomatoOpeningStock(
  base: string,
  password: string,
  quantity: number,
): Promise<string> {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('Opening stock must be a positive safe integer.');
  }

  const api = await createApiClient(base, password);
  const page = await api.get<IngredientPage>(
    '/ingredients?search=Tomato&page=1&size=100',
  );

  const tomato = page.items.find(
    (item) => item.name === 'Tomato',
  );

  if (
    page.page.totalPages > 1 ||
    !tomato ||
    tomato.unit !== 'g' ||
    !tomato.active
  ) {
    throw new Error('Tomato fixture definition conflict.');
  }

  const stockPath = `/ingredients/${tomato.id}/stock`;
  const movementPath =
    `/inventory/movements?ingredientId=${tomato.id}&page=1&size=100`;

  let stock = await api.get<InventoryItem>(stockPath);
  let movements = await api.get<StockMovementPage>(movementPath);

  if (
    stock.onHand === 0 &&
    stock.reserved === 0 &&
    stock.available === 0 &&
    movements.page.totalItems === 0
  ) {
    await api.post('/inventory/adjustments', {
      ingredientId: tomato.id,
      quantityDelta: quantity,
      reason: 'INITIAL_STOCK',
      note: 'Final Sprint Tomato opening stock',
    });

    stock = await api.get<InventoryItem>(stockPath);
    movements = await api.get<StockMovementPage>(movementPath);
  }

  if (
    stock.onHand !== quantity ||
    stock.reserved !== 0 ||
    stock.available !== quantity ||
    !stock.ingredientActive ||
    movements.page.totalItems !== 1 ||
    movements.items[0]?.reason !== 'INITIAL_STOCK' ||
    movements.items[0]?.quantity !== quantity
  ) {
    throw new Error('Tomato opening stock conflict.');
  }

  return tomato.id;
}

export async function main(): Promise<void> {
  const environment = requireFinalEnvironment(
    process.env.FINAL_FIXTURE_ENV,
  );

  const configuredStock = process.env.FINAL_TOMATO_OPENING_STOCK;

  if (
    (environment === 'e2e' || environment === 'performance') &&
    configuredStock === undefined
  ) {
    throw new Error(
      'FINAL_TOMATO_OPENING_STOCK must be explicitly configured for E2E or performance.',
    );
  }

  const openingStock = configuredStock !== undefined
    ? Number(configuredStock)
    : environment === 'jury' ? 1000 : undefined;

  if (
    openingStock !== undefined &&
    (!Number.isSafeInteger(openingStock) || openingStock <= 0)
  ) {
    throw new Error('Invalid FINAL_TOMATO_OPENING_STOCK.');
  }

  const databaseUrl = process.env.DATABASE_URL;
  const password = process.env.DEMO_SEED_PASSWORD;

  if (!databaseUrl || !password) {
    throw new Error(
      'DATABASE_URL and DEMO_SEED_PASSWORD must be explicitly configured.',
    );
  }

  const url = new URL(databaseUrl);

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error(
      'Final fixture loading requires a dedicated local PostgreSQL URL.',
    );
  }

  assertFinalDatabase(environment, decodeURIComponent(url.pathname.slice(1)));

  const app = configureApp(
    await NestFactory.create<NestExpressApplication>(AppModule, {
      logger: false,
    }),
  );

  try {
    const { db } = app.get(DatabaseService);

    const identity = await sql<{ database_name: string }>`SELECT current_database() AS database_name`.execute(db);

    assertFinalDatabase(
      environment,
      identity.rows[0]?.database_name ?? '',
    );

    const prepareFixtures = async (): Promise<void> => {
      await app.get(MigrationRunner).migrateToLatest();

      await seedDemoData(
        db,
        app.get(InventoryService),
        app.get(RecipesService),
        password,
      );

      const staffIds = await prepareFinalStaffFixtures(
        db,
        password,
        environment,
      );

      console.log(`PASS | Final staff fixtures: ${staffIds.length}`);

      await app.listen(0, '127.0.0.1');

      const address = app.getHttpServer().address() as AddressInfo;

      const result = await prepareFinalDemoData(
        `http://127.0.0.1:${address.port}/v1`,
        password,
      );

      Logger.log(
        JSON.stringify({
          environment,
          database: FINAL_ENVIRONMENTS[environment],
          activeLowStockCount: result.lowStockIds.length,
          sufficientStockCount: 1,
          inactiveControlCount: 1,
        }),
        'FinalDemoSeed',
      );

      if (openingStock !== undefined) {
        await prepareTomatoOpeningStock(
          `http://127.0.0.1:${address.port}/v1`,
          password,
          openingStock,
        );
        console.log(`PASS | Tomato opening stock: ${openingStock} g`);
      } else {
        console.log('INFO | Tomato opening stock not configured');
      }


      if (environment === 'performance') {
        const base = `http://127.0.0.1:${address.port}/v1`;

        const manager = await createApiClient(base, password);
        const waiter = await createApiClient(base, password, 'WAITER');
        const chef = await createApiClient(base, password, 'CHEF');

        const catalog = await preparePerformanceCatalog(manager);

        const orderIds = await preparePerformanceOrders(
          db,
          waiter,
          chef,
          catalog.menuItemIds,
        );

        await verifyPerformanceDataset(
          db,
          catalog.ingredientId,
          orderIds,
        );
      }

      console.log('PASS | Final fixture preparation completed');
    };

    if (environment === 'performance') {
      await withPerformanceFixtureLock(db, prepareFixtures);
    } else {
      await prepareFixtures();
    }
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof Error
        ? error.message
        : 'Final fixture preparation failed.',
    );

    process.exitCode = 1;
  });
}
