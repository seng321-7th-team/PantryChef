import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { API_PREFIX } from '../app.setup';
import type { IngredientForOrder } from '../catalog/ingredients/ingredient.types';
import type { OrderRecipe } from '../catalog/recipes/recipe.types';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { compareCodeUnits } from '../common/sort/compare-code-units';
import { DatabaseService } from '../database/database.service';
import type { Database, JsonValue, Unit } from '../database/database.types';
import { runInTransaction } from '../database/transaction';
import type { StockRow } from '../inventory/inventory.types';
import { ReservationsService, type ReservationLine } from '../inventory/reservations.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import { CREATE_ORDER_SCOPE, IdempotencyService, type IdempotencyKeyRef } from './idempotency/idempotency.service';
import { requestHash } from './idempotency/request-hash';
import { OrderQueriesService } from './order-queries.service';
import {
  CURRENT_RECIPES_FOR_ORDER,
  INGREDIENTS_FOR_ORDER,
  MENU_ITEMS_FOR_ORDER,
  STOCK_ROWS_FOR_ORDER,
  type CurrentRecipesForOrder,
  type IngredientsForOrder,
  type LockedMenuItem,
  type MenuItemsForOrder,
  type StockRowsForOrder,
} from './order-ports';
import type { IngredientDemand, Order } from './order.types';
import { OrdersRepository } from './orders.repository';

/** Units of the contract (`Unit`), also `ck_ingredients_unit`. */
const UNITS: ReadonlySet<string> = new Set<Unit>(['g', 'ml', 'piece']);

/** `POST /orders` after the guards, the `Idempotency-Key` check and body validation. */
export interface CreateOrderCommand {
  /** The authenticated waiter: `orders.created_by` and the owner of the key. */
  userId: string;
  /** The checked `Idempotency-Key` header. */
  idempotencyKey: string;
  /** The validated body; its canonical JSON is the request hash. */
  order: CreateOrderDto;
}

/** The answer of `POST /orders`: always `201`, either new or the saved response of the key. */
export interface CreateOrderResult {
  status: number;
  /** The `Order`; on a replay, the body saved with the key. */
  body: Order | JsonValue;
  /** `Location` of the order. */
  headers: Record<string, string>;
  /** True when this is the saved response of an earlier request (`Idempotent-Replayed: true`). */
  replayed: boolean;
}

/** `/v1/orders/{orderId}`: the `Location` of a new order (contract `Location`, a URI reference). */
export function orderLocation(orderId: string): string {
  return `/${API_PREFIX}/orders/${orderId}`;
}

function menuItemUnavailable(detail: string): ProblemException {
  return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.MENU_ITEM_UNAVAILABLE, 'Menu item unavailable', {
    detail,
  });
}

/** Distinct values in first-seen order. */
function distinct(values: Iterable<string>): string[] {
  return [...new Set(values)];
}

/**
 * Order creation (S3-16, `POST /orders`): one transaction that claims the idempotency key,
 * checks the menu, recipes and stock, writes the order and reserves its ingredients
 * (database-schema.md §7, S3-16 plan §3 with decision K4).
 *
 * Steps, in this order; the first failure stops the flow and rolls everything back, the key
 * claim included, so nothing is stored for a failed request:
 *
 * 1. claim the key (`IdempotencyService.claim`); a replay answers with the saved response;
 * 2. lock the menu items `FOR SHARE`: unknown or archived → `422 MENU_ITEM_UNAVAILABLE`;
 * 3. read the current recipes: none → `422 MENU_ITEM_UNAVAILABLE`;
 * 4. lock the stock rows of every ingredient `FOR UPDATE` in ascending id order; a missing row
 *    breaks an invariant (500);
 * 5. read the ingredients without a lock: inactive → `422 MENU_ITEM_UNAVAILABLE`; an unknown
 *    unit breaks an invariant (500);
 * 6. compare demand and available stock in PostgreSQL `numeric`: any shortage →
 *    `409 INSUFFICIENT_STOCK` with every shortage in `shortages[]`;
 * 7. write the order, its items (`line_no` in request order) and the first status entry;
 * 8. reserve the ingredients (`ReservationsService.reserveForOrder`);
 * 9. read the order back with the `GET /orders/{orderId}` queries and save it with the key.
 *
 * Lock order: `menu_items` (SHARE) → `inventory` (UPDATE, ascending ingredient id). `ingredients`
 * is not locked (K4). A deadlock or serialization failure reruns the whole transaction
 * (`runInTransaction`). Logs contain no request data.
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly idempotency: IdempotencyService,
    private readonly orders: OrdersRepository,
    private readonly queries: OrderQueriesService,
    private readonly reservations: ReservationsService,
    @Inject(MENU_ITEMS_FOR_ORDER) private readonly menuItems: MenuItemsForOrder,
    @Inject(CURRENT_RECIPES_FOR_ORDER) private readonly recipes: CurrentRecipesForOrder,
    @Inject(STOCK_ROWS_FOR_ORDER) private readonly stock: StockRowsForOrder,
    @Inject(INGREDIENTS_FOR_ORDER) private readonly ingredients: IngredientsForOrder,
  ) {}

  createOrder(command: CreateOrderCommand): Promise<CreateOrderResult> {
    const key: IdempotencyKeyRef = { userId: command.userId, scope: CREATE_ORDER_SCOPE, key: command.idempotencyKey };
    const hash = requestHash(command.order);
    return runInTransaction(this.database.db, async (trx) => {
      const claim = await this.idempotency.claim(trx, { ...key, requestHash: hash });
      if (claim.outcome === 'replay') {
        return { ...claim.response, replayed: true };
      }

      const order = await this.writeOrder(trx, command);
      const response = { status: HttpStatus.CREATED, body: order, headers: { Location: orderLocation(order.id) } };
      // `Order` holds only JSON values; the interface just has no index signature.
      await this.idempotency.complete(trx, { ...key, response: { ...response, body: order as unknown as JsonValue } });
      return { ...response, replayed: false };
    });
  }

  /** Steps 2 to 9 for a claimed key. */
  private async writeOrder(trx: Transaction<Database>, command: CreateOrderCommand): Promise<Order> {
    const items = command.order.items.map((item) => ({ ...item, menuItemId: item.menuItemId.toLowerCase() }));
    const menuItemIds = distinct(items.map((item) => item.menuItemId));

    const menu = await this.lockMenuItems(trx, menuItemIds);
    const recipes = await this.currentRecipes(trx, menuItemIds);
    const ingredientIds = distinct([...recipes.values()].flatMap((recipe) => recipe.lines.map((line) => line.ingredientId.toLowerCase())));
    const stock = await this.lockStockRows(trx, ingredientIds);
    const ingredients = await this.readIngredients(trx, ingredientIds, menuItemIds, recipes);

    const demands: IngredientDemand[] = items.flatMap((item) =>
      recipeOf(recipes, item.menuItemId).lines.map((line) => ({
        ingredientId: line.ingredientId.toLowerCase(),
        quantityPerPortion: line.quantity,
        portions: item.quantity,
      })),
    );
    await this.checkStock(trx, demands, stock, ingredients);

    const { orderId, itemIds } = await this.orders.insertOrder(trx, {
      createdBy: command.userId,
      tableLabel: command.order.tableLabel,
      note: command.order.note,
      items: items.map((item) => {
        const menuItem = menu.get(item.menuItemId) as LockedMenuItem;
        return {
          menuItemId: item.menuItemId,
          menuItemName: menuItem.name,
          unitPrice: menuItem.price,
          quantity: item.quantity,
          recipeVersion: recipeOf(recipes, item.menuItemId).version,
          note: item.note,
        };
      }),
    });

    const lines: ReservationLine[] = items.flatMap((item, index) =>
      recipeOf(recipes, item.menuItemId).lines.map((line) => {
        const ingredientId = line.ingredientId.toLowerCase();
        const ingredient = ingredients.get(ingredientId) as IngredientForOrder;
        return {
          orderItemId: itemIds[index],
          ingredientId,
          ingredientName: ingredient.name,
          unit: ingredient.unit as Unit,
          quantityPerPortion: line.quantity,
          portions: item.quantity,
        };
      }),
    );
    await this.reservations.reserveForOrder(trx, { orderId, performedBy: command.userId, lines, lockedStock: stock });

    const order = await this.queries.findOrder(trx, orderId);
    if (order === undefined) {
      throw new Error('The new order could not be read back in its own transaction.');
    }
    return order;
  }

  /** Step 2: `FOR SHARE`; every ordered menu item must exist and be active. */
  private async lockMenuItems(trx: Transaction<Database>, menuItemIds: string[]): Promise<Map<string, LockedMenuItem>> {
    const menu = await this.menuItems.lockMenuItemsForOrder(trx, menuItemIds);
    const unavailable = menuItemIds.filter((id) => menu.get(id)?.active !== true);
    if (unavailable.length > 0) {
      throw menuItemUnavailable(`These menu items are archived or do not exist: ${unavailable.join(', ')}.`);
    }
    return menu;
  }

  /** Step 3: every ordered menu item must have a current recipe. */
  private async currentRecipes(trx: Transaction<Database>, menuItemIds: string[]): Promise<Map<string, OrderRecipe>> {
    const recipes = await this.recipes.getCurrentRecipesForOrder(trx, menuItemIds);
    const withoutRecipe = menuItemIds.filter((id) => !recipes.has(id));
    if (withoutRecipe.length > 0) {
      throw menuItemUnavailable(`These menu items have no current recipe: ${withoutRecipe.join(', ')}.`);
    }
    return recipes;
  }

  /** Step 4: `FOR UPDATE`, ascending ingredient id. Every ingredient has a stock row (database-schema.md §7). */
  private async lockStockRows(trx: Transaction<Database>, ingredientIds: string[]): Promise<Map<string, StockRow>> {
    const stock = await this.stock.lockStockRows(trx, ingredientIds);
    const missing = ingredientIds.filter((id) => !stock.has(id));
    if (missing.length > 0) {
      this.logger.error(`Ingredients without a stock row: ${missing.sort(compareCodeUnits).join(', ')}. Every ingredient must have one.`);
      throw new Error('An ingredient of the order has no stock row.');
    }
    return stock;
  }

  /**
   * Step 5: no lock (K4). An ingredient that a recipe line references always exists (foreign key)
   * and has a known unit (`ck_ingredients_unit`); anything else is a server error. An inactive one
   * makes every menu item whose current recipe uses it unavailable.
   */
  private async readIngredients(
    trx: Transaction<Database>,
    ingredientIds: string[],
    menuItemIds: string[],
    recipes: ReadonlyMap<string, OrderRecipe>,
  ): Promise<Map<string, IngredientForOrder>> {
    const ingredients = await this.ingredients.getIngredientsForOrder(trx, ingredientIds);
    const broken = ingredientIds.filter((id) => !UNITS.has(ingredients.get(id)?.unit ?? ''));
    if (broken.length > 0) {
      this.logger.error(`Ingredients that are missing or have an unknown unit: ${broken.sort(compareCodeUnits).join(', ')}.`);
      throw new Error('An ingredient of the order is missing or has an unknown unit.');
    }

    const usesInactive = menuItemIds.filter((menuItemId) =>
      recipeOf(recipes, menuItemId).lines.some((line) => ingredients.get(line.ingredientId.toLowerCase())?.active === false),
    );
    if (usesInactive.length > 0) {
      throw menuItemUnavailable(`The current recipe of these menu items uses an inactive ingredient: ${usesInactive.join(', ')}.`);
    }
    return ingredients;
  }

  /** Step 6: all or nothing; every short ingredient is reported. */
  private async checkStock(
    trx: Transaction<Database>,
    demands: readonly IngredientDemand[],
    stock: ReadonlyMap<string, StockRow>,
    ingredients: ReadonlyMap<string, IngredientForOrder>,
  ): Promise<void> {
    const available = new Map([...stock.entries()].map(([id, row]) => [id, row.available]));
    const shortfalls = await this.orders.findShortfalls(trx, demands, available);
    if (shortfalls.length === 0) {
      return;
    }
    const count = shortfalls.length;
    throw new ProblemException(HttpStatus.CONFLICT, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock', {
      detail: `The order needs more of ${count} ${count === 1 ? 'ingredient' : 'ingredients'} than is currently available.`,
      extensions: {
        // `StockShortage` in api/openapi.yaml; numbers like every quantity of the API.
        shortages: shortfalls.map((shortfall) => {
          const ingredient = ingredients.get(shortfall.ingredientId) as IngredientForOrder;
          return {
            ingredientId: shortfall.ingredientId,
            ingredientName: ingredient.name,
            unit: ingredient.unit,
            required: Number(shortfall.required),
            available: Number(shortfall.available),
          };
        }),
      },
    });
  }
}

/** The current recipe of an ordered menu item; step 3 guarantees it. */
function recipeOf(recipes: ReadonlyMap<string, OrderRecipe>, menuItemId: string): OrderRecipe {
  return recipes.get(menuItemId) as OrderRecipe;
}
