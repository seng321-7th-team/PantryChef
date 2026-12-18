import type { CompiledQuery, QueryResult } from 'kysely';
import { resultScriptedKysely, type ResultScriptedDriver } from '../../test/support/result-scripted-kysely';
import type { StockRow } from './inventory.types';
import {
  ReservationsService,
  type ReservationLine,
  type ReserveForOrderInput,
} from './reservations.service';

const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
const WAITER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const PIZZA_ITEM = '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01';
const PANCAKE_ITEM = '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a02';
const FLOUR = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const MILK = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a52';

function stockRow(ingredientId: string): StockRow {
  return { ingredientId, onHand: '5000', reserved: '100', available: '4900' };
}

const LINES: ReservationLine[] = [
  { orderItemId: PIZZA_ITEM, ingredientId: FLOUR, ingredientName: 'Flour', unit: 'g', quantityPerPortion: '125.5', portions: 2 },
  { orderItemId: PANCAKE_ITEM, ingredientId: FLOUR, ingredientName: 'Flour', unit: 'g', quantityPerPortion: '200.25', portions: 3 },
  { orderItemId: PANCAKE_ITEM, ingredientId: MILK, ingredientName: 'Milk', unit: 'ml', quantityPerPortion: '0.1', portions: 3 },
];

/** What `OrdersRepository.readStatusChangeTime` returns: microseconds are kept. */
const AT = '2026-12-09 20:41:07.123456+00';

function input(overrides: Partial<ReserveForOrderInput> = {}): ReserveForOrderInput {
  return {
    orderId: ORDER_ID,
    performedBy: WAITER_ID,
    lines: LINES,
    lockedStock: new Map([
      [FLOUR, stockRow(FLOUR)],
      [MILK, stockRow(MILK)],
    ]),
    ...overrides,
  };
}

/**
 * Answers like PostgreSQL would for `lines`: the reservation INSERT returns one id per line, the
 * movement INSERT and the inventory UPDATE report `movements` and `stockRows` changed rows.
 */
function database(lines: readonly ReservationLine[], counts: { movements?: number; stockRows?: number } = {}) {
  const distinct = new Set(lines.map((line) => line.ingredientId.toLowerCase())).size;
  return resultScriptedKysely((query: CompiledQuery): QueryResult<unknown> => {
    if (query.sql.startsWith('insert into "reservations"')) {
      return {
        rows: lines.map((line, index) => ({ id: `00000000-0000-4000-8000-00000000000${index + 1}`, ingredient_id: line.ingredientId.toLowerCase() })),
      };
    }
    if (query.sql.includes('INSERT INTO stock_movements')) {
      return { rows: [], numAffectedRows: BigInt(counts.movements ?? lines.length) };
    }
    if (query.sql.includes('UPDATE inventory')) {
      return { rows: [], numAffectedRows: BigInt(counts.stockRows ?? distinct) };
    }
    throw new Error(`Unexpected query: ${query.sql}`);
  });
}

async function reserve(driverAndDb: { db: ReturnType<typeof resultScriptedKysely>['db'] }, request: ReserveForOrderInput): Promise<void> {
  const service = new ReservationsService();
  await driverAndDb.db.transaction().execute((tx) => service.reserveForOrder(tx, request));
}

function compact(sqlText: string): string {
  return sqlText.replace(/\s+/g, ' ').trim();
}

describe('ReservationsService.reserveForOrder', () => {
  describe('writes', () => {
    let driver: ResultScriptedDriver;

    beforeEach(async () => {
      const fake = database(LINES);
      driver = fake.driver;
      await reserve(fake, input());
    });

    it('sends three statements in one transaction of the caller and commits nothing itself', () => {
      expect(driver.queries).toHaveLength(3);
      expect(driver.transactions).toEqual([{ settings: {}, outcome: 'commit' }]);
    });

    it('inserts one ACTIVE reservation per line and multiplies the quantity in SQL numeric', () => {
      const [insert] = driver.queries;

      expect(insert.sql).toBe(
        'insert into "reservations" ("order_id", "order_item_id", "ingredient_id", "ingredient_name_snapshot", "unit_snapshot", "quantity", "status") values ' +
          '($1, $2, $3, $4, $5, cast($6 as numeric) * cast($7 as integer), $8), ' +
          '($9, $10, $11, $12, $13, cast($14 as numeric) * cast($15 as integer), $16), ' +
          '($17, $18, $19, $20, $21, cast($22 as numeric) * cast($23 as integer), $24) ' +
          'returning "id", "ingredient_id"',
      );
      expect(insert.parameters).toEqual([
        ORDER_ID, PIZZA_ITEM, FLOUR, 'Flour', 'g', '125.5', 2, 'ACTIVE',
        ORDER_ID, PANCAKE_ITEM, FLOUR, 'Flour', 'g', '200.25', 3, 'ACTIVE',
        ORDER_ID, PANCAKE_ITEM, MILK, 'Milk', 'ml', '0.1', 3, 'ACTIVE',
      ]);
    });

    it('adds one RESERVE movement per new reservation, with on_hand unchanged and a running reserved total in item order', () => {
      const movements = driver.queries[1];

      expect(compact(movements.sql)).toBe(
        'INSERT INTO stock_movements (ingredient_id, order_id, reservation_id, type, unit_snapshot, quantity, on_hand_after, reserved_after, performed_by) ' +
          "SELECT r.ingredient_id, r.order_id, r.id, 'RESERVE', r.unit_snapshot, r.quantity, inv.on_hand, " +
          'inv.reserved + sum(r.quantity) OVER ( PARTITION BY r.ingredient_id ORDER BY oi.line_no ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW), ' +
          'cast($1 as uuid) ' +
          'FROM reservations AS r JOIN order_items AS oi ON oi.id = r.order_item_id JOIN inventory AS inv ON inv.ingredient_id = r.ingredient_id ' +
          'WHERE r.id = ANY(cast($2 as uuid[]))',
      );
      expect(movements.parameters).toEqual([
        WAITER_ID,
        ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'],
      ]);
    });

    it('raises inventory.reserved by the total of each ingredient and leaves on_hand alone', () => {
      const update = driver.queries[2];

      expect(compact(update.sql)).toBe(
        'UPDATE inventory AS inv SET reserved = inv.reserved + totals.quantity, updated_at = now() ' +
          'FROM (SELECT ingredient_id, sum(quantity) AS quantity FROM reservations WHERE id = ANY(cast($1 as uuid[])) GROUP BY ingredient_id) AS totals ' +
          'WHERE inv.ingredient_id = totals.ingredient_id',
      );
      expect(update.sql).not.toContain('on_hand');
      expect(update.parameters).toEqual([
        ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'],
      ]);
    });
  });

  it('finds the locked row of an ingredient id written in upper case', async () => {
    const lines = [{ ...LINES[0], ingredientId: FLOUR.toUpperCase() }];
    const fake = database(lines);

    await expect(reserve(fake, input({ lines }))).resolves.toBeUndefined();
  });

  describe('rejects input that breaks its rules, before writing anything', () => {
    async function expectRejected(request: ReserveForOrderInput, message: string | RegExp): Promise<void> {
      const fake = database(request.lines);

      await expect(reserve(fake, request)).rejects.toThrow(message);
      expect(fake.driver.queries).toEqual([]);
      expect(fake.driver.transactions).toEqual([{ settings: {}, outcome: 'rollback' }]);
    }

    it('without lines', async () => {
      await expectRejected(input({ lines: [] }), 'reserveForOrder needs at least one reservation line.');
    });

    it.each([0, 51, 1.5, Number.NaN])('with %s portions', async (portions) => {
      await expectRejected(
        input({ lines: [{ ...LINES[0], portions }] }),
        `Reservation portions must be an integer from 1 to 50, not ${portions}.`,
      );
    });

    it.each(['0', '0.000', '-1', '1e3', '1,5', '', ' 1', '.5', '01', 'abc'])('with the quantity per portion "%s"', async (quantity) => {
      await expectRejected(
        input({ lines: [{ ...LINES[0], quantityPerPortion: quantity }] }),
        `Reservation quantity per portion must be a positive exact decimal, not "${quantity}".`,
      );
    });

    it('with the same order item and ingredient twice, in any letter case', async () => {
      await expectRejected(
        input({ lines: [LINES[0], { ...LINES[0], orderItemId: PIZZA_ITEM.toUpperCase(), ingredientId: FLOUR.toUpperCase() }] }),
        /reserves ingredient .* more than once/,
      );
    });

    it('when the caller has not locked the stock row of every ingredient', async () => {
      await expectRejected(
        input({ lockedStock: new Map([[FLOUR, stockRow(FLOUR)]]) }),
        `The stock rows of ingredients ${MILK} are not locked by the caller.`,
      );
    });
  });

  describe('fails, so that the caller rolls back, when PostgreSQL changes fewer rows than expected', () => {
    it.each([
      ['RESERVE stock movements', { movements: 2 }, 'Expected to write 3 RESERVE stock movements, wrote 2.'],
      ['inventory rows', { stockRows: 1 }, 'Expected to write 2 inventory rows, wrote 1.'],
    ])('for %s', async (_case, counts, message) => {
      const fake = database(LINES, counts);

      await expect(reserve(fake, input())).rejects.toThrow(message);
      expect(fake.driver.transactions).toEqual([{ settings: {}, outcome: 'rollback' }]);
    });
  });
});

const RESERVATION_IDS = ['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a3'];

/** The ACTIVE reservations of ORDER_ID: two of flour (two items) and one of milk. */
const ACTIVE = [
  { id: RESERVATION_IDS[0], ingredient_id: FLOUR },
  { id: RESERVATION_IDS[1], ingredient_id: FLOUR },
  { id: RESERVATION_IDS[2], ingredient_id: MILK },
];

interface ResolveScript {
  /** Ingredient ids whose stock rows the lock query returns. */
  locked?: string[];
  /** Reservations the UPDATE … RETURNING resolves. */
  resolved?: Array<{ id: string; ingredient_id: string }>;
  movements?: number;
  stockRows?: number;
}

/** Answers the four statements of consumeForOrder like PostgreSQL would for ACTIVE. */
function resolveDatabase(script: ResolveScript = {}) {
  const resolved = script.resolved ?? ACTIVE;
  return resultScriptedKysely((query: CompiledQuery): QueryResult<unknown> => {
    if (query.sql.startsWith('select "inventory"."ingredient_id" from "inventory"')) {
      return { rows: (script.locked ?? [FLOUR, MILK]).map((id) => ({ ingredient_id: id })) };
    }
    if (query.sql.startsWith('update "reservations"')) {
      return { rows: resolved };
    }
    if (query.sql.includes('INSERT INTO stock_movements')) {
      return { rows: [], numAffectedRows: BigInt(script.movements ?? resolved.length) };
    }
    if (query.sql.includes('UPDATE inventory')) {
      return { rows: [], numAffectedRows: BigInt(script.stockRows ?? new Set(resolved.map((row) => row.ingredient_id)).size) };
    }
    throw new Error(`Unexpected query: ${query.sql}`);
  });
}

async function consume(fake: { db: ReturnType<typeof resultScriptedKysely>['db'] }): Promise<void> {
  const service = new ReservationsService();
  await fake.db.transaction().execute((tx) => service.consumeForOrder(tx, { orderId: ORDER_ID, performedBy: WAITER_ID, at: AT }));
}

async function release(fake: { db: ReturnType<typeof resultScriptedKysely>['db'] }): Promise<void> {
  const service = new ReservationsService();
  await fake.db.transaction().execute((tx) => service.releaseForOrder(tx, { orderId: ORDER_ID, performedBy: WAITER_ID, at: AT }));
}

describe('ReservationsService.consumeForOrder (S3-17)', () => {
  describe('writes', () => {
    let driver: ResultScriptedDriver;

    beforeEach(async () => {
      const fake = resolveDatabase();
      driver = fake.driver;
      await consume(fake);
    });

    it('sends four statements in one transaction of the caller and commits nothing itself', () => {
      expect(driver.queries).toHaveLength(4);
      expect(driver.transactions).toEqual([{ settings: {}, outcome: 'commit' }]);
    });

    it('first locks only the stock rows of the order\'s ACTIVE reservations, in ascending ingredient id', () => {
      const [lock] = driver.queries;

      expect(lock.sql).toBe(
        'select "inventory"."ingredient_id" from "inventory" where "inventory"."ingredient_id" in ' +
          '(select "reservations"."ingredient_id" from "reservations" where "reservations"."order_id" = $1 and "reservations"."status" = $2) ' +
          'order by "inventory"."ingredient_id" for update of "inventory"',
      );
      expect(lock.parameters).toEqual([ORDER_ID, 'ACTIVE']);
    });

    it('then marks every ACTIVE reservation of the order CONSUMED with resolved_at = the time of the change', () => {
      const update = driver.queries[1];

      expect(update.sql).toBe(
        'update "reservations" set "status" = $1, "resolved_at" = $2::timestamptz where "order_id" = $3 and "status" = $4 returning "id", "ingredient_id"',
      );
      expect(update.parameters).toEqual(['CONSUMED', AT, ORDER_ID, 'ACTIVE']);
    });

    it('adds one CONSUME movement per reservation: negative quantity, on_hand and reserved both lower by the running total', () => {
      const movements = driver.queries[2];

      expect(compact(movements.sql)).toBe(
        'INSERT INTO stock_movements (ingredient_id, order_id, reservation_id, type, unit_snapshot, quantity, on_hand_after, reserved_after, performed_by, created_at) ' +
          "SELECT r.ingredient_id, r.order_id, r.id, 'CONSUME', r.unit_snapshot, -r.quantity, " +
          'inv.on_hand - sum(r.quantity) OVER running, inv.reserved - sum(r.quantity) OVER running, cast($1 as uuid), cast($2 as timestamptz) ' +
          'FROM reservations AS r JOIN order_items AS oi ON oi.id = r.order_item_id JOIN inventory AS inv ON inv.ingredient_id = r.ingredient_id ' +
          'WHERE r.id = ANY(cast($3 as uuid[])) ' +
          'WINDOW running AS (PARTITION BY r.ingredient_id ORDER BY oi.line_no ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)',
      );
      expect(movements.parameters).toEqual([WAITER_ID, AT, RESERVATION_IDS]);
    });

    it('lowers on_hand and reserved by the same total per ingredient, so available does not change', () => {
      const update = driver.queries[3];

      expect(compact(update.sql)).toBe(
        'UPDATE inventory AS inv SET on_hand = inv.on_hand - totals.quantity, reserved = inv.reserved - totals.quantity, updated_at = now() ' +
          'FROM (SELECT ingredient_id, sum(quantity) AS quantity FROM reservations WHERE id = ANY(cast($1 as uuid[])) GROUP BY ingredient_id) AS totals ' +
          'WHERE inv.ingredient_id = totals.ingredient_id',
      );
      expect(update.parameters).toEqual([RESERVATION_IDS]);
    });
  });

  describe('fails, so that the caller rolls back, when an invariant is broken', () => {
    it('for an order without any ACTIVE reservation (nothing would be deducted)', async () => {
      const fake = resolveDatabase({ locked: [], resolved: [] });

      await expect(consume(fake)).rejects.toThrow(`Order ${ORDER_ID} has no ACTIVE reservation; every order reserves at least one ingredient.`);
      expect(fake.driver.queries).toHaveLength(2);
      expect(fake.driver.transactions).toEqual([{ settings: {}, outcome: 'rollback' }]);
    });

    it('for a reservation whose stock row was not locked', async () => {
      const fake = resolveDatabase({ locked: [FLOUR] });

      await expect(consume(fake)).rejects.toThrow(`The stock rows of ingredients ${MILK} were not locked before their reservations changed.`);
      expect(fake.driver.queries).toHaveLength(2);
    });

    it.each([
      ['CONSUME stock movements', { movements: 2 }, 'Expected to write 3 CONSUME stock movements, wrote 2.'],
      ['inventory rows', { stockRows: 1 }, 'Expected to write 2 inventory rows, wrote 1.'],
    ])('when PostgreSQL writes fewer %s than expected', async (_case, counts, message) => {
      const fake = resolveDatabase(counts);

      await expect(consume(fake)).rejects.toThrow(message);
      expect(fake.driver.transactions).toEqual([{ settings: {}, outcome: 'rollback' }]);
    });
  });
});

describe('ReservationsService.releaseForOrder (S3-18)', () => {
  let driver: ResultScriptedDriver;

  beforeEach(async () => {
    const fake = resolveDatabase();
    driver = fake.driver;
    await release(fake);
  });

  it('locks the same stock rows first, in ascending ingredient id', () => {
    expect(driver.queries).toHaveLength(4);
    expect(driver.queries[0].sql).toContain('order by "inventory"."ingredient_id" for update of "inventory"');
    expect(driver.transactions).toEqual([{ settings: {}, outcome: 'commit' }]);
  });

  it('marks every ACTIVE reservation of the order RELEASED with resolved_at = the time of the change', () => {
    expect(driver.queries[1].parameters).toEqual(['RELEASED', AT, ORDER_ID, 'ACTIVE']);
  });

  it('adds one RELEASE movement per reservation: negative quantity, on_hand unchanged, reserved lower by the running total', () => {
    const movements = driver.queries[2];

    expect(compact(movements.sql)).toBe(
      'INSERT INTO stock_movements (ingredient_id, order_id, reservation_id, type, unit_snapshot, quantity, on_hand_after, reserved_after, performed_by, created_at) ' +
        "SELECT r.ingredient_id, r.order_id, r.id, 'RELEASE', r.unit_snapshot, -r.quantity, " +
        'inv.on_hand, inv.reserved - sum(r.quantity) OVER running, cast($1 as uuid), cast($2 as timestamptz) ' +
        'FROM reservations AS r JOIN order_items AS oi ON oi.id = r.order_item_id JOIN inventory AS inv ON inv.ingredient_id = r.ingredient_id ' +
        'WHERE r.id = ANY(cast($3 as uuid[])) ' +
        'WINDOW running AS (PARTITION BY r.ingredient_id ORDER BY oi.line_no ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)',
    );
    expect(movements.parameters).toEqual([WAITER_ID, AT, RESERVATION_IDS]);
  });

  it('lowers only reserved; on_hand is not touched', () => {
    const update = driver.queries[3];

    expect(compact(update.sql)).toBe(
      'UPDATE inventory AS inv SET reserved = inv.reserved - totals.quantity, updated_at = now() ' +
        'FROM (SELECT ingredient_id, sum(quantity) AS quantity FROM reservations WHERE id = ANY(cast($1 as uuid[])) GROUP BY ingredient_id) AS totals ' +
        'WHERE inv.ingredient_id = totals.ingredient_id',
    );
    expect(update.sql).not.toContain('on_hand');
  });

  it('fails like consumeForOrder for an order without an ACTIVE reservation', async () => {
    const fake = resolveDatabase({ locked: [], resolved: [] });

    await expect(release(fake)).rejects.toThrow(`Order ${ORDER_ID} has no ACTIVE reservation`);
  });

  it('names the RELEASE movements when PostgreSQL writes fewer than expected', async () => {
    const fake = resolveDatabase({ movements: 1 });

    await expect(release(fake)).rejects.toThrow('Expected to write 3 RELEASE stock movements, wrote 1.');
  });
});
