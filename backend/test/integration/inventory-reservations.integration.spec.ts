import type { Kysely, Transaction } from 'kysely';
import type { Database, Unit } from '../../src/database/database.types';
import type { StockRow } from '../../src/inventory/inventory.types';
import { ReservationsService, type ReservationLine } from '../../src/inventory/reservations.service';
import { createMigratedSchema, describeWithDatabase, type MigratedSchema } from '../support/integration-schema';

/**
 * ReservationsService.reserveForOrder on a real PostgreSQL server (S3-16 plan §3 step 8, §10
 * item 7). The test sets up users, ingredients, stock, menu items, recipes, an order and its
 * items with its own SQL, locks the stock rows FOR UPDATE in its transaction as the order flow
 * will, and then calls the service. Uses its own schema (test/support/integration-schema.ts).
 */

interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
}

describeWithDatabase('ReservationsService on PostgreSQL', () => {
  jest.setTimeout(30_000);

  let schema: MigratedSchema;
  let db: Kysely<Database>;
  let waiterId: string;
  let pizzaId: string;
  let pancakeId: string;
  const flour: Ingredient = { id: '', name: 'Flour', unit: 'g' };
  const milk: Ingredient = { id: '', name: 'Milk', unit: 'ml' };
  const cheese: Ingredient = { id: '', name: 'Cheese', unit: 'g' };
  const service = new ReservationsService();

  async function createIngredient(ingredient: Ingredient, onHand: string, reserved: string): Promise<void> {
    ({ id: ingredient.id } = await db
      .insertInto('ingredients')
      .values({ name: ingredient.name, unit: ingredient.unit, low_stock_threshold: 0 })
      .returning('id')
      .executeTakeFirstOrThrow());
    await db.insertInto('inventory').values({ ingredient_id: ingredient.id, on_hand: onHand, reserved }).execute();
  }

  async function createMenuItem(name: string): Promise<string> {
    const { id } = await db.insertInto('menu_items').values({ name, price: '10.00' }).returning('id').executeTakeFirstOrThrow();
    await db.insertInto('recipes').values({ menu_item_id: id, version: 1, is_current: true, updated_by: waiterId }).execute();
    return id;
  }

  /** An order with items in the given sequence; `ids` sets the item ids (and so their id order). */
  async function createOrder(items: Array<{ id: string; menuItemId: string; portions: number }>): Promise<string> {
    const { id: orderId } = await db
      .insertInto('orders')
      .values({ status: 'PENDING', total_price: '0.00', created_by: waiterId })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const [index, item] of items.entries()) {
      await db
        .insertInto('order_items')
        .values({
          id: item.id,
          order_id: orderId,
          menu_item_id: item.menuItemId,
          recipe_version: 1,
          menu_item_name_snapshot: 'Item',
          quantity: item.portions,
          unit_price: '10.00',
          note: null,
          line_no: index + 1,
        })
        .execute();
    }
    return orderId;
  }

  /** Locks the stock rows FOR UPDATE in ascending id order, as `lockStockRows` (#162) does. */
  async function lockStock(tx: Transaction<Database>, ingredientIds: string[]): Promise<Map<string, StockRow>> {
    const rows = await tx
      .selectFrom('inventory')
      .select(['ingredient_id', 'on_hand', 'reserved', 'available'])
      .where('ingredient_id', 'in', ingredientIds)
      .orderBy('ingredient_id')
      .forUpdate()
      .execute();
    return new Map(
      rows.map((row): [string, StockRow] => [
        row.ingredient_id,
        { ingredientId: row.ingredient_id, onHand: row.on_hand, reserved: row.reserved, available: row.available },
      ]),
    );
  }

  function line(orderItemId: string, ingredient: Ingredient, quantityPerPortion: string, portions: number): ReservationLine {
    return { orderItemId, ingredientId: ingredient.id, ingredientName: ingredient.name, unit: ingredient.unit, quantityPerPortion, portions };
  }

  async function reserveInTransaction(tx: Transaction<Database>, orderId: string, lines: ReservationLine[]): Promise<void> {
    const lockedStock = await lockStock(tx, [...new Set(lines.map((item) => item.ingredientId))]);
    await service.reserveForOrder(tx, { orderId, performedBy: waiterId, lines, lockedStock });
  }

  async function stock(ingredient: Ingredient) {
    return db
      .selectFrom('inventory')
      .select(['on_hand', 'reserved', 'available'])
      .where('ingredient_id', '=', ingredient.id)
      .executeTakeFirstOrThrow();
  }

  async function countsFor(orderId: string): Promise<{ reservations: number; movements: number }> {
    const reservations = await db.selectFrom('reservations').select('id').where('order_id', '=', orderId).execute();
    const movements = await db.selectFrom('stock_movements').select('id').where('order_id', '=', orderId).execute();
    return { reservations: reservations.length, movements: movements.length };
  }

  beforeAll(async () => {
    schema = await createMigratedSchema('reservations');
    db = schema.db;
    ({ id: waiterId } = await db
      .insertInto('users')
      .values({ username: 'it.reserve', full_name: 'Reservation Waiter', password_hash: 'x', role: 'WAITER' })
      .returning('id')
      .executeTakeFirstOrThrow());
    await createIngredient(flour, '5000', '100');
    await createIngredient(milk, '10', '0');
    await createIngredient(cheese, '1000', '0');
    pizzaId = await createMenuItem('Pizza');
    pancakeId = await createMenuItem('Pancake');
  });

  afterAll(async () => {
    await schema.drop();
  });

  describe('two items that use the same ingredient', () => {
    // Line 1 has the larger id, so a running total in id order would differ from item order.
    const pizzaItem = '00000000-0000-4000-8000-0000000000b2';
    const pancakeItem = '00000000-0000-4000-8000-0000000000b1';
    let orderId: string;

    beforeAll(async () => {
      orderId = await createOrder([
        { id: pizzaItem, menuItemId: pizzaId, portions: 2 },
        { id: pancakeItem, menuItemId: pancakeId, portions: 3 },
      ]);
      await db.transaction().execute((tx) =>
        reserveInTransaction(tx, orderId, [
          line(pizzaItem, flour, '125.5', 2),
          line(pizzaItem, cheese, '80', 2),
          line(pancakeItem, flour, '200.25', 3),
          line(pancakeItem, milk, '0.1', 3),
        ]),
      );
    });

    it('creates one ACTIVE reservation per item and ingredient, two of them for the shared flour, with exact quantities', async () => {
      const rows = await db
        .selectFrom('reservations')
        .select(['order_item_id', 'ingredient_id', 'ingredient_name_snapshot', 'unit_snapshot', 'quantity', 'status', 'resolved_at'])
        .where('order_id', '=', orderId)
        .orderBy('ingredient_name_snapshot')
        .orderBy('quantity')
        .execute();

      expect(rows).toEqual([
        { order_item_id: pizzaItem, ingredient_id: cheese.id, ingredient_name_snapshot: 'Cheese', unit_snapshot: 'g', quantity: '160', status: 'ACTIVE', resolved_at: null },
        { order_item_id: pizzaItem, ingredient_id: flour.id, ingredient_name_snapshot: 'Flour', unit_snapshot: 'g', quantity: '251.0', status: 'ACTIVE', resolved_at: null },
        { order_item_id: pancakeItem, ingredient_id: flour.id, ingredient_name_snapshot: 'Flour', unit_snapshot: 'g', quantity: '600.75', status: 'ACTIVE', resolved_at: null },
        // 0.1 × 3 is 0.30000000000000004 in JavaScript; numeric keeps it exact.
        { order_item_id: pancakeItem, ingredient_id: milk.id, ingredient_name_snapshot: 'Milk', unit_snapshot: 'ml', quantity: '0.3', status: 'ACTIVE', resolved_at: null },
      ]);
    });

    it('adds one RESERVE movement per reservation: on_hand_after = on_hand, reserved_after rising in item order', async () => {
      const rows = await db
        .selectFrom('stock_movements as sm')
        .innerJoin('reservations as r', 'r.id', 'sm.reservation_id')
        .select([
          'r.order_item_id',
          'sm.ingredient_id',
          'sm.type',
          'sm.quantity',
          'sm.on_hand_after',
          'sm.reserved_after',
          'sm.performed_by',
          'sm.reason',
          'r.quantity as reservation_quantity',
          'sm.unit_snapshot',
          'r.unit_snapshot as reservation_unit',
        ])
        .where('sm.order_id', '=', orderId)
        .orderBy('sm.ingredient_id')
        .orderBy('sm.reserved_after')
        .execute();

      const byIngredient = (ingredient: Ingredient) => rows.filter((row) => row.ingredient_id === ingredient.id);
      expect(rows).toHaveLength(4);
      for (const row of rows) {
        expect(row).toMatchObject({ type: 'RESERVE', performed_by: waiterId, reason: null });
        expect(row.quantity).toBe(row.reservation_quantity);
        expect(row.unit_snapshot).toBe(row.reservation_unit);
      }
      expect(byIngredient(milk).map((row) => row.unit_snapshot)).toEqual(['ml']);
      expect(byIngredient(flour).map((row) => [row.order_item_id, row.on_hand_after, row.reserved_after])).toEqual([
        [pizzaItem, '5000', '351.0'],
        [pancakeItem, '5000', '951.75'],
      ]);
      expect(byIngredient(milk).map((row) => [row.on_hand_after, row.reserved_after])).toEqual([['10', '0.3']]);
      expect(byIngredient(cheese).map((row) => [row.on_hand_after, row.reserved_after])).toEqual([['1000', '160']]);
    });

    it('raises inventory.reserved by each ingredient total and leaves on_hand unchanged', async () => {
      expect(await stock(flour)).toEqual({ on_hand: '5000', reserved: '951.75', available: '4048.25' });
      expect(await stock(milk)).toEqual({ on_hand: '10', reserved: '0.3', available: '9.7' });
      expect(await stock(cheese)).toEqual({ on_hand: '1000', reserved: '160', available: '840' });
    });
  });

  it('leaves no trace when the transaction rolls back', async () => {
    const item = '00000000-0000-4000-8000-0000000000c1';
    const orderId = await createOrder([{ id: item, menuItemId: pancakeId, portions: 1 }]);
    const before = [await stock(flour), await stock(milk)];
    const rollback = new Error('roll back');

    await expect(
      db.transaction().execute(async (tx) => {
        await reserveInTransaction(tx, orderId, [line(item, flour, '200.25', 1), line(item, milk, '0.1', 1)]);
        expect(await tx.selectFrom('reservations').select('id').where('order_id', '=', orderId).execute()).toHaveLength(2);
        throw rollback;
      }),
    ).rejects.toBe(rollback);

    expect(await countsFor(orderId)).toEqual({ reservations: 0, movements: 0 });
    expect([await stock(flour), await stock(milk)]).toEqual(before);
  });

  it('is stopped by the database CHECK if more is reserved than is available, and writes nothing', async () => {
    const item = '00000000-0000-4000-8000-0000000000d1';
    const orderId = await createOrder([{ id: item, menuItemId: pancakeId, portions: 3 }]);
    const before = await stock(milk);

    const error = await db
      .transaction()
      .execute((tx) => reserveInTransaction(tx, orderId, [line(item, milk, '5', 3)]))
      .catch((reason: unknown) => reason as { code?: string; constraint?: string });

    // 0.3 already reserved + 15 > 10 on hand: the movement's own CHECK fails first.
    expect(error).toMatchObject({ code: '23514', constraint: 'ck_stock_movements_after' });
    expect(await countsFor(orderId)).toEqual({ reservations: 0, movements: 0 });
    expect(await stock(milk)).toEqual(before);
  });
});
