import { Logger } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { IngredientForOrder } from '../catalog/ingredients/ingredient.types';
import type { OrderRecipe } from '../catalog/recipes/recipe.types';
import { ProblemException } from '../common/problem/problem-details';
import type { DatabaseService } from '../database/database.service';
import type { Database } from '../database/database.types';
import type { StockRow } from '../inventory/inventory.types';
import type { ReservationsService, ReserveForOrderInput } from '../inventory/reservations.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import {
  CREATE_ORDER_SCOPE,
  type ClaimResult,
  type IdempotencyClaim,
  type IdempotencyCompletion,
  type IdempotencyService,
} from './idempotency/idempotency.service';
import { requestHash } from './idempotency/request-hash';
import type { OrderQueriesService } from './order-queries.service';
import type { LockedMenuItem } from './order-ports';
import type { IngredientDemand, IngredientShortfall, NewOrder, Order } from './order.types';
import type { OrdersRepository } from './orders.repository';
import { orderLocation, OrdersService, type CreateOrderCommand } from './orders.service';

const WAITER = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const KEY = 'order-key-0001';
const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
const PIZZA = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01';
const SALAD = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02';
const FLOUR = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const CHEESE = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a52';
const LETTUCE = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a53';
const ITEM_IDS = ['0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01', '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a02', '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a03'];

const ORDER = { id: ORDER_ID, orderNumber: 1042, status: 'PENDING' } as unknown as Order;

/** The steps the service took, in order. */
type Step =
  | 'claim'
  | 'lockMenuItems'
  | 'getCurrentRecipes'
  | 'lockStockRows'
  | 'getIngredients'
  | 'findShortfalls'
  | 'insertOrder'
  | 'reserveForOrder'
  | 'findOrder'
  | 'complete';

const ALL_STEPS: Step[] = [
  'claim',
  'lockMenuItems',
  'getCurrentRecipes',
  'lockStockRows',
  'getIngredients',
  'findShortfalls',
  'insertOrder',
  'reserveForOrder',
  'findOrder',
  'complete',
];

interface World {
  claim: ClaimResult;
  menu: Map<string, LockedMenuItem>;
  recipes: Map<string, OrderRecipe>;
  stock: Map<string, StockRow>;
  ingredients: Map<string, IngredientForOrder>;
  shortfalls: IngredientShortfall[];
  order: Order | undefined;
}

function world(): World {
  return {
    claim: { outcome: 'claimed' },
    menu: new Map([
      [PIZZA, { active: true, name: 'Margherita Pizza', price: '240.00' }],
      [SALAD, { active: true, name: 'Garden Salad', price: '150.50' }],
    ]),
    recipes: new Map([
      [PIZZA, { version: 3, lines: [{ ingredientId: FLOUR, quantity: '200' }, { ingredientId: CHEESE, quantity: '125.5' }] }],
      [SALAD, { version: 1, lines: [{ ingredientId: CHEESE, quantity: '20' }, { ingredientId: LETTUCE, quantity: '1' }] }],
    ]),
    stock: new Map([
      [FLOUR, { ingredientId: FLOUR, onHand: '5000', reserved: '0', available: '5000' }],
      [CHEESE, { ingredientId: CHEESE, onHand: '1000', reserved: '200', available: '800' }],
      [LETTUCE, { ingredientId: LETTUCE, onHand: '10', reserved: '0', available: '10' }],
    ]),
    ingredients: new Map([
      [FLOUR, { name: 'Flour', unit: 'g', active: true }],
      [CHEESE, { name: 'Mozzarella', unit: 'g', active: true }],
      [LETTUCE, { name: 'Lettuce', unit: 'piece', active: true }],
    ]),
    shortfalls: [],
    order: ORDER,
  };
}

/** OrdersService over fakes that record each step and its arguments. */
function harness(state: World) {
  const steps: Step[] = [];
  const trx = { fake: 'transaction' } as unknown as Transaction<Database>;
  const seen = {
    transactions: [] as unknown[],
    claims: [] as IdempotencyClaim[],
    menuItemIds: [] as (readonly string[])[],
    recipeMenuItemIds: [] as (readonly string[])[],
    stockIngredientIds: [] as (readonly string[])[],
    ingredientIds: [] as (readonly string[])[],
    demands: [] as (readonly IngredientDemand[])[],
    available: [] as ReadonlyMap<string, string>[],
    orders: [] as NewOrder[],
    reservations: [] as ReserveForOrderInput[],
    completions: [] as IdempotencyCompletion[],
  };
  function step<T>(name: Step, executor: unknown, result: T): Promise<T> {
    steps.push(name);
    seen.transactions.push(executor);
    return Promise.resolve(result);
  }

  const database = {
    db: { transaction: () => ({ execute: <T>(work: (tx: Transaction<Database>) => Promise<T>) => work(trx) }) },
  } as unknown as DatabaseService;
  const idempotency = {
    claim: (tx: unknown, claim: IdempotencyClaim) => {
      seen.claims.push(claim);
      return step('claim', tx, state.claim);
    },
    complete: (tx: unknown, completion: IdempotencyCompletion) => {
      seen.completions.push(completion);
      return step('complete', tx, undefined);
    },
  } as unknown as IdempotencyService;
  const orders = {
    findShortfalls: (tx: unknown, demands: readonly IngredientDemand[], available: ReadonlyMap<string, string>) => {
      seen.demands.push(demands);
      seen.available.push(available);
      return step('findShortfalls', tx, state.shortfalls);
    },
    insertOrder: (tx: unknown, order: NewOrder) => {
      seen.orders.push(order);
      return step('insertOrder', tx, { orderId: ORDER_ID, itemIds: ITEM_IDS.slice(0, order.items.length) });
    },
  } as unknown as OrdersRepository;
  const queries = { findOrder: (tx: unknown) => step('findOrder', tx, state.order) } as unknown as OrderQueriesService;
  const reservations = {
    reserveForOrder: (tx: unknown, input: ReserveForOrderInput) => {
      seen.reservations.push(input);
      return step('reserveForOrder', tx, undefined);
    },
  } as unknown as ReservationsService;

  const service = new OrdersService(
    database,
    idempotency,
    orders,
    queries,
    reservations,
    {
      lockMenuItemsForOrder: (tx, ids) => {
        seen.menuItemIds.push(ids);
        return step('lockMenuItems', tx, state.menu);
      },
    },
    {
      getCurrentRecipesForOrder: (tx, ids) => {
        seen.recipeMenuItemIds.push(ids);
        return step('getCurrentRecipes', tx, state.recipes);
      },
    },
    {
      lockStockRows: (tx, ids) => {
        seen.stockIngredientIds.push(ids);
        return step('lockStockRows', tx, state.stock);
      },
    },
    {
      getIngredientsForOrder: (tx, ids) => {
        seen.ingredientIds.push(ids);
        return step('getIngredients', tx, state.ingredients);
      },
    },
  );
  return { service, steps, seen, trx };
}

function command(order: Partial<CreateOrderDto> = {}): CreateOrderCommand {
  return {
    userId: WAITER,
    idempotencyKey: KEY,
    order: {
      tableLabel: 'T12',
      items: [
        { menuItemId: PIZZA, quantity: 2, note: 'Extra crispy' },
        { menuItemId: SALAD, quantity: 1 },
      ],
      ...order,
    } as CreateOrderDto,
  };
}

async function problemOf(promise: Promise<unknown>): Promise<ProblemException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ProblemException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a ProblemException');
}

describe('OrdersService.createOrder', () => {
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logError.mockRestore();
  });

  it('runs every step in order in one transaction and answers 201 with Location', async () => {
    const { service, steps, seen, trx } = harness(world());

    const result = await service.createOrder(command());

    expect(steps).toEqual(ALL_STEPS);
    expect(new Set(seen.transactions)).toEqual(new Set([trx]));
    expect(result).toEqual({
      status: 201,
      body: ORDER,
      headers: { Location: `/v1/orders/${ORDER_ID}` },
      replayed: false,
    });
    expect(orderLocation(ORDER_ID)).toBe(`/v1/orders/${ORDER_ID}`);
  });

  it('claims the key of this user and scope with the hash of the validated body', async () => {
    const { service, seen } = harness(world());
    const request = command();

    await service.createOrder(request);

    expect(seen.claims).toEqual([{ userId: WAITER, scope: CREATE_ORDER_SCOPE, key: KEY, requestHash: requestHash(request.order) }]);
  });

  it('asks each port once, with distinct lower-case IDs', async () => {
    const { service, seen } = harness(world());

    await service.createOrder(
      command({
        items: [
          { menuItemId: PIZZA.toUpperCase(), quantity: 1 },
          { menuItemId: SALAD, quantity: 1 },
          { menuItemId: PIZZA, quantity: 3 },
        ],
      }),
    );

    expect(seen.menuItemIds).toEqual([[PIZZA, SALAD]]);
    expect(seen.recipeMenuItemIds).toEqual([[PIZZA, SALAD]]);
    expect(seen.stockIngredientIds).toEqual([[FLOUR, CHEESE, LETTUCE]]);
    expect(seen.ingredientIds).toEqual([[FLOUR, CHEESE, LETTUCE]]);
  });

  it('checks the demand of every item and recipe line against the locked available stock', async () => {
    const { service, seen } = harness(world());

    await service.createOrder(
      command({
        items: [
          { menuItemId: PIZZA, quantity: 2 },
          { menuItemId: SALAD, quantity: 1 },
          { menuItemId: PIZZA, quantity: 3 },
        ],
      }),
    );

    // The same menu item in two items counts twice; the sum is PostgreSQL's (findShortfalls).
    expect(seen.demands).toEqual([
      [
        { ingredientId: FLOUR, quantityPerPortion: '200', portions: 2 },
        { ingredientId: CHEESE, quantityPerPortion: '125.5', portions: 2 },
        { ingredientId: CHEESE, quantityPerPortion: '20', portions: 1 },
        { ingredientId: LETTUCE, quantityPerPortion: '1', portions: 1 },
        { ingredientId: FLOUR, quantityPerPortion: '200', portions: 3 },
        { ingredientId: CHEESE, quantityPerPortion: '125.5', portions: 3 },
      ],
    ]);
    expect(seen.available).toEqual([
      new Map([
        [FLOUR, '5000'],
        [CHEESE, '800'],
        [LETTUCE, '10'],
      ]),
    ]);
  });

  it('writes the items in request order with the name, price and recipe version under the locks', async () => {
    const { service, seen } = harness(world());

    await service.createOrder(
      command({
        note: 'Birthday',
        items: [
          { menuItemId: SALAD, quantity: 1 },
          { menuItemId: PIZZA, quantity: 2, note: 'Extra crispy' },
        ],
      }),
    );

    expect(seen.orders).toEqual([
      {
        createdBy: WAITER,
        tableLabel: 'T12',
        note: 'Birthday',
        items: [
          { menuItemId: SALAD, menuItemName: 'Garden Salad', unitPrice: '150.50', quantity: 1, recipeVersion: 1, note: undefined },
          {
            menuItemId: PIZZA,
            menuItemName: 'Margherita Pizza',
            unitPrice: '240.00',
            quantity: 2,
            recipeVersion: 3,
            note: 'Extra crispy',
          },
        ],
      },
    ]);
  });

  it('reserves one line per order item and ingredient, with the locked stock rows', async () => {
    const state = world();
    const { service, seen } = harness(state);

    await service.createOrder(command());

    expect(seen.reservations).toEqual([
      {
        orderId: ORDER_ID,
        performedBy: WAITER,
        lockedStock: state.stock,
        lines: [
          { orderItemId: ITEM_IDS[0], ingredientId: FLOUR, ingredientName: 'Flour', unit: 'g', quantityPerPortion: '200', portions: 2 },
          {
            orderItemId: ITEM_IDS[0],
            ingredientId: CHEESE,
            ingredientName: 'Mozzarella',
            unit: 'g',
            quantityPerPortion: '125.5',
            portions: 2,
          },
          {
            orderItemId: ITEM_IDS[1],
            ingredientId: CHEESE,
            ingredientName: 'Mozzarella',
            unit: 'g',
            quantityPerPortion: '20',
            portions: 1,
          },
          { orderItemId: ITEM_IDS[1], ingredientId: LETTUCE, ingredientName: 'Lettuce', unit: 'piece', quantityPerPortion: '1', portions: 1 },
        ],
      },
    ]);
  });

  it('saves the order read back with the GET queries as the response of the key', async () => {
    const { service, seen } = harness(world());

    await service.createOrder(command());

    expect(seen.completions).toEqual([
      {
        userId: WAITER,
        scope: CREATE_ORDER_SCOPE,
        key: KEY,
        response: { status: 201, body: ORDER, headers: { Location: `/v1/orders/${ORDER_ID}` } },
      },
    ]);
  });

  it('answers a replay with the saved response and writes nothing', async () => {
    const state = world();
    const saved = { status: 201, body: { id: ORDER_ID }, headers: { Location: `/v1/orders/${ORDER_ID}` } };
    state.claim = { outcome: 'replay', response: saved };
    const { service, steps } = harness(state);

    await expect(service.createOrder(command())).resolves.toEqual({ ...saved, replayed: true });
    expect(steps).toEqual(['claim']);
  });

  describe('stops at the first failing step', () => {
    it.each([
      ['an unknown menu item', (state: World) => state.menu.delete(SALAD), `These menu items are archived or do not exist: ${SALAD}.`],
      [
        'an archived menu item',
        (state: World) => state.menu.set(PIZZA, { active: false, name: 'Margherita Pizza', price: '240.00' }),
        `These menu items are archived or do not exist: ${PIZZA}.`,
      ],
    ])('422 MENU_ITEM_UNAVAILABLE for %s, before the recipes', async (_case, change, detail) => {
      const state = world();
      change(state);
      const { service, steps } = harness(state);

      const problem = await problemOf(service.createOrder(command()));

      expect(problem.getStatus()).toBe(422);
      expect(problem.toProblem()).toMatchObject({ code: 'MENU_ITEM_UNAVAILABLE', title: 'Menu item unavailable', detail });
      expect(steps).toEqual(['claim', 'lockMenuItems']);
    });

    it('lists every unavailable menu item in request order', async () => {
      const state = world();
      state.menu.clear();
      const { service } = harness(state);

      const problem = await problemOf(service.createOrder(command()));

      expect(problem.toProblem().detail).toBe(`These menu items are archived or do not exist: ${PIZZA}, ${SALAD}.`);
    });

    it('422 MENU_ITEM_UNAVAILABLE for a menu item without a current recipe, before the stock', async () => {
      const state = world();
      state.recipes.delete(PIZZA);
      const { service, steps } = harness(state);

      const problem = await problemOf(service.createOrder(command()));

      expect(problem.toProblem()).toMatchObject({
        status: 422,
        code: 'MENU_ITEM_UNAVAILABLE',
        detail: `These menu items have no current recipe: ${PIZZA}.`,
      });
      expect(steps).toEqual(['claim', 'lockMenuItems', 'getCurrentRecipes']);
    });

    it('500 when an ingredient has no stock row (an invariant), logged without request data', async () => {
      const state = world();
      state.stock.delete(LETTUCE);
      const { service, steps } = harness(state);

      await expect(service.createOrder(command())).rejects.toThrow('An ingredient of the order has no stock row.');
      expect(steps).toEqual(['claim', 'lockMenuItems', 'getCurrentRecipes', 'lockStockRows']);
      expect(logError).toHaveBeenCalledWith(`Ingredients without a stock row: ${LETTUCE}. Every ingredient must have one.`);
    });

    it('422 MENU_ITEM_UNAVAILABLE when a current recipe uses an inactive ingredient, before the stock check', async () => {
      const state = world();
      state.ingredients.set(LETTUCE, { name: 'Lettuce', unit: 'piece', active: false });
      const { service, steps } = harness(state);

      const problem = await problemOf(service.createOrder(command()));

      expect(problem.toProblem()).toMatchObject({
        status: 422,
        code: 'MENU_ITEM_UNAVAILABLE',
        detail: `The current recipe of these menu items uses an inactive ingredient: ${SALAD}.`,
      });
      expect(steps).toEqual(['claim', 'lockMenuItems', 'getCurrentRecipes', 'lockStockRows', 'getIngredients']);
    });

    it.each([
      ['an unknown unit', (state: World) => state.ingredients.set(FLOUR, { name: 'Flour', unit: 'kg', active: true })],
      ['a missing ingredient', (state: World) => state.ingredients.delete(FLOUR)],
    ])('500 for %s (an invariant), before the stock check', async (_case, change) => {
      const state = world();
      change(state);
      const { service, steps } = harness(state);

      await expect(service.createOrder(command())).rejects.toThrow('An ingredient of the order is missing or has an unknown unit.');
      expect(steps).toEqual(['claim', 'lockMenuItems', 'getCurrentRecipes', 'lockStockRows', 'getIngredients']);
      expect(logError).toHaveBeenCalledWith(`Ingredients that are missing or have an unknown unit: ${FLOUR}.`);
    });

    it('409 INSUFFICIENT_STOCK with every shortage, before any write', async () => {
      const state = world();
      state.shortfalls = [
        { ingredientId: CHEESE, required: '271.000', available: '200.5' },
        { ingredientId: LETTUCE, required: '12', available: '10' },
      ];
      const { service, steps } = harness(state);

      const problem = await problemOf(service.createOrder(command()));

      expect(problem.getStatus()).toBe(409);
      expect(problem.toProblem()).toEqual({
        type: '/problems/insufficient-stock',
        title: 'Insufficient stock',
        status: 409,
        code: 'INSUFFICIENT_STOCK',
        detail: 'The order needs more of 2 ingredients than is currently available.',
        shortages: [
          { ingredientId: CHEESE, ingredientName: 'Mozzarella', unit: 'g', required: 271, available: 200.5 },
          { ingredientId: LETTUCE, ingredientName: 'Lettuce', unit: 'piece', required: 12, available: 10 },
        ],
      });
      expect(steps).toEqual(['claim', 'lockMenuItems', 'getCurrentRecipes', 'lockStockRows', 'getIngredients', 'findShortfalls']);
    });

    it('says "1 ingredient" for a single shortage, as in the contract example', async () => {
      const state = world();
      state.shortfalls = [{ ingredientId: FLOUR, required: '6000', available: '5000' }];
      const { service } = harness(state);

      const problem = await problemOf(service.createOrder(command()));

      expect(problem.toProblem().detail).toBe('The order needs more of 1 ingredient than is currently available.');
    });
  });

  it('fails (500) when the new order cannot be read back, without saving a response', async () => {
    const state = world();
    state.order = undefined;
    const { service, steps } = harness(state);

    await expect(service.createOrder(command())).rejects.toThrow('The new order could not be read back in its own transaction.');
    expect(steps).not.toContain('complete');
  });
});
