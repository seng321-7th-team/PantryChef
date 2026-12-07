import type { CompiledQuery, DatabaseConnection, Driver, QueryResult } from 'kysely';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import { kyselyWith } from '../../../test/support/fake-kysely';
import type { IngredientRow } from './ingredient.mapper';
import type { IngredientAudit } from './ingredient-audit';
import { escapeLike, IngredientsService } from './ingredients.service';
import type { StockRecords } from './stock-records';

// Simulated database: a scripted Kysely driver that records the SQL, the parameters and the
// transaction calls, and answers each query with the next scripted result. No PostgreSQL server
// is involved, so these tests don't show that the SQL, the constraint name or the rollback work
// on a real database.

type Answer = Array<Record<string, unknown>> | Error;

class ScriptedDriver implements Driver {
  readonly events: string[] = [];
  readonly queries: Array<{ sql: string; parameters: readonly unknown[] }> = [];
  /** `savepoint`, `release savepoint` and `rollback to savepoint` statements, which answer no scripted result. */
  readonly savepoints: string[] = [];
  private readonly answers: Answer[] = [];

  answer(...answers: Answer[]) {
    this.answers.push(...answers);
  }

  init(): Promise<void> {
    return Promise.resolve();
  }
  acquireConnection(): Promise<DatabaseConnection> {
    const connection: DatabaseConnection = {
      executeQuery: <R>(query: CompiledQuery): Promise<QueryResult<R>> => {
        const savepoint = /^(savepoint|release savepoint|rollback to savepoint) /i.exec(query.sql);
        if (savepoint) {
          this.savepoints.push(query.sql);
          this.events.push(savepoint[1].toLowerCase() === 'release savepoint' ? 'release' : savepoint[1].toLowerCase());
          return Promise.resolve({ rows: [] });
        }
        this.queries.push({ sql: query.sql, parameters: query.parameters });
        this.events.push('query');
        const next = this.answers.shift() ?? [];
        if (next instanceof Error) return Promise.reject(next);
        return Promise.resolve({ rows: next as R[] });
      },
      streamQuery: () => {
        throw new Error('not used');
      },
    };
    return Promise.resolve(connection);
  }
  beginTransaction(): Promise<void> {
    return this.record('begin');
  }
  commitTransaction(): Promise<void> {
    return this.record('commit');
  }
  rollbackTransaction(): Promise<void> {
    return this.record('rollback');
  }
  releaseConnection(): Promise<void> {
    return Promise.resolve();
  }
  destroy(): Promise<void> {
    return Promise.resolve();
  }

  private record(event: string): Promise<void> {
    this.events.push(event);
    return Promise.resolve();
  }
}

function pgError(code: string, constraint?: string): Error {
  return Object.assign(new Error(`pg error ${code}`), { code, constraint });
}

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const CREATED = new Date('2026-12-02T10:00:00.000Z');

function row(overrides: Partial<IngredientRow> = {}): IngredientRow {
  return {
    id: ID,
    name: 'Mozzarella',
    unit: 'g',
    low_stock_threshold: '1000.5',
    active: true,
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

/**
 * The service over the scripted driver, with stubs for the agreed `StockRecords` and
 * `IngredientAudit` interfaces. The stubs add `isStockInUse` and `audit` to `driver.events`, so a
 * test sees them in order with the queries and the transaction calls.
 */
function setup(
  createStockRecord: StockRecords['createStockRecord'] = () => Promise.resolve(),
  deps: { isStockInUse?: StockRecords['isStockInUse']; record?: IngredientAudit['record'] } = {},
) {
  const driver = new ScriptedDriver();
  const stockRecords = {
    createStockRecord: jest.fn(createStockRecord),
    isStockInUse: jest.fn<ReturnType<StockRecords['isStockInUse']>, Parameters<StockRecords['isStockInUse']>>((tx, id) => {
      driver.events.push('isStockInUse');
      return deps.isStockInUse ? deps.isStockInUse(tx, id) : Promise.resolve(false);
    }),
  };
  const audit = {
    record: jest.fn<ReturnType<IngredientAudit['record']>, Parameters<IngredientAudit['record']>>((tx, entry) => {
      driver.events.push('audit');
      return deps.record ? deps.record(tx, entry) : Promise.resolve('audit-id');
    }),
  };
  const service = new IngredientsService(new DatabaseService(kyselyWith(driver)), stockRecords, audit);
  return { driver, stockRecords, audit, service };
}

async function problemOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ProblemException);
  return (error as ProblemException).toProblem();
}

describe('IngredientsService.createIngredient', () => {
  it('inserts the trimmed name and the stock row in one transaction and returns the API shape', async () => {
    const { driver, stockRecords, service } = setup();
    driver.answer([row({ name: 'Mozzarella' })]);

    const created = await service.createIngredient({ name: '  Mozzarella \t', unit: 'g', lowStockThreshold: 1000.5 });

    expect(created).toEqual({
      id: ID,
      name: 'Mozzarella',
      unit: 'g',
      lowStockThreshold: 1000.5,
      active: true,
      createdAt: '2026-12-02T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    });
    expect(driver.queries[0].sql).toMatch(/^insert into "ingredients" \("name", "unit", "low_stock_threshold"\) values \(\$1, \$2, \$3\) returning \*$/);
    expect(driver.queries[0].parameters).toEqual(['Mozzarella', 'g', 1000.5]);
    expect(stockRecords.createStockRecord).toHaveBeenCalledTimes(1);
    const [tx, ingredientId] = stockRecords.createStockRecord.mock.calls[0];
    expect(tx.isTransaction).toBe(true);
    expect(ingredientId).toBe(ID);
    expect(driver.events).toEqual(['begin', 'query', 'commit']);
  });

  it('keeps the case of the name', async () => {
    const { driver, service } = setup();
    driver.answer([row({ name: 'mozzarella DI bufala' })]);

    await service.createIngredient({ name: 'mozzarella DI bufala', unit: 'g', lowStockThreshold: 0 });

    expect(driver.queries[0].parameters[0]).toBe('mozzarella DI bufala');
  });

  it.each([
    ['uq_ingredients_name', 'the initial schema'],
    ['uq_ingredients_name_lower', 'the case-insensitive index (#180)'],
  ])('answers 409 DUPLICATE_RESOURCE for a violation of %s (%s), without creating the stock row', async (constraint) => {
    const { driver, stockRecords, service } = setup();
    driver.answer(pgError('23505', constraint));

    const problem = await problemOf(service.createIngredient({ name: ' Mozzarella ', unit: 'g', lowStockThreshold: 1 }));

    expect(problem).toMatchObject({ status: 409, code: 'DUPLICATE_RESOURCE' });
    expect(problem.detail).toContain('"Mozzarella"');
    expect(stockRecords.createStockRecord).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'query', 'rollback']);
  });

  it('passes on other database errors unchanged and rolls back', async () => {
    const { driver, service } = setup();
    const checkViolation = pgError('23514', 'ck_ingredients_threshold');
    driver.answer(checkViolation);

    await expect(service.createIngredient({ name: 'Basil', unit: 'g', lowStockThreshold: 1 })).rejects.toBe(checkViolation);
    expect(driver.events).toEqual(['begin', 'query', 'rollback']);
  });

  it('passes on a unique violation of another constraint instead of answering 409', async () => {
    const { driver, stockRecords, service } = setup();
    const otherUnique = pgError('23505', 'pk_ingredients');
    driver.answer(otherUnique);

    await expect(service.createIngredient({ name: 'Basil', unit: 'g', lowStockThreshold: 1 })).rejects.toBe(otherUnique);
    expect(stockRecords.createStockRecord).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'query', 'rollback']);
  });

  it.each([
    ['another error code with a name constraint', pgError('23514', 'uq_ingredients_name_lower')],
    ['a unique violation without a constraint name', pgError('23505')],
    ['a unique violation of a similar but different name', pgError('23505', 'uq_ingredients_name_lower_old')],
  ])('passes on %s unchanged instead of answering 409', async (_case, error) => {
    const { driver, stockRecords, service } = setup();
    driver.answer(error);

    await expect(service.createIngredient({ name: 'Basil', unit: 'g', lowStockThreshold: 1 })).rejects.toBe(error);
    expect(stockRecords.createStockRecord).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'query', 'rollback']);
  });

  it('rolls back the ingredient when the stock row cannot be created', async () => {
    const failure = new Error('inventory insert failed');
    const { driver, service } = setup(() => Promise.reject(failure));
    driver.answer([row()]);

    await expect(service.createIngredient({ name: 'Mozzarella', unit: 'g', lowStockThreshold: 1 })).rejects.toBe(failure);
    expect(driver.events).toEqual(['begin', 'query', 'rollback']);
  });

  it.each(['', '   ', '\t\n'])('answers 422 VALIDATION_FAILED on name for the blank name %j without a query', async (name) => {
    const { driver, stockRecords, service } = setup();

    const problem = await problemOf(service.createIngredient({ name, unit: 'g', lowStockThreshold: 1 }));

    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', errors: [{ field: 'name' }] });
    expect(driver.events).toEqual([]);
    expect(stockRecords.createStockRecord).not.toHaveBeenCalled();
  });

  it.each([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a negative value', -1],
  ])('answers 422 VALIDATION_FAILED on lowStockThreshold for %s without a transaction', async (_case, lowStockThreshold) => {
    const { driver, stockRecords, service } = setup();

    const problem = await problemOf(service.createIngredient({ name: 'Basil', unit: 'g', lowStockThreshold }));

    expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', errors: [{ field: 'lowStockThreshold' }] });
    expect(driver.events).toEqual([]);
    expect(stockRecords.createStockRecord).not.toHaveBeenCalled();
  });

  it('accepts a threshold of 0', async () => {
    const { driver, service } = setup();
    driver.answer([row({ low_stock_threshold: '0' })]);

    await expect(service.createIngredient({ name: 'Basil', unit: 'g', lowStockThreshold: 0 })).resolves.toMatchObject({
      lowStockThreshold: 0,
    });
    expect(driver.events).toEqual(['begin', 'query', 'commit']);
  });
});

describe('IngredientsService.getIngredientsForOrder', () => {
  const OTHER_ID = 'c4f1a2b3-5d6e-4f70-8a9b-0c1d2e3f4a52';

  /** Runs the call in a transaction of a second scripted database, so its queries show which connection was used. */
  async function inCallerTransaction(service: IngredientsService, ingredientIds: readonly string[], ...answers: Answer[]) {
    const caller = new ScriptedDriver();
    caller.answer(...answers);
    const result = await kyselyWith(caller)
      .transaction()
      .execute((tx) => service.getIngredientsForOrder(tx, ingredientIds));
    return { caller, result };
  }

  it('reads name, unit and active with one query in the supplied transaction, without a lock or an active filter', async () => {
    const { driver, service } = setup();

    const { caller, result } = await inCallerTransaction(
      service,
      [ID, OTHER_ID],
      [
        { id: ID, name: 'Mozzarella', unit: 'g', active: true },
        { id: OTHER_ID, name: 'Basil', unit: 'piece', active: false },
      ],
    );

    expect(caller.queries).toHaveLength(1);
    expect(caller.queries[0].sql).toBe('select "id", "name", "unit", "active" from "ingredients" where "id" in ($1, $2)');
    expect(caller.queries[0].sql).not.toMatch(/\bfor (update|share|no key update|key share)\b/i);
    expect(caller.events).toEqual(['begin', 'query', 'commit']);
    expect(driver.events).toEqual([]);
    expect(result).toEqual(
      new Map([
        [ID, { name: 'Mozzarella', unit: 'g', active: true }],
        [OTHER_ID, { name: 'Basil', unit: 'piece', active: false }],
      ]),
    );
  });

  it('compares IDs in lower case, reads a repeated ID once and keys the map by the stored id', async () => {
    const { service } = setup();

    const { caller, result } = await inCallerTransaction(
      service,
      [OTHER_ID.toUpperCase(), ID.toUpperCase(), OTHER_ID, ID],
      [
        { id: ID, name: 'Mozzarella', unit: 'g', active: true },
        { id: OTHER_ID, name: 'Basil', unit: 'piece', active: true },
      ],
    );

    expect(caller.queries[0].parameters).toEqual([ID, OTHER_ID].sort());
    expect([...result.keys()].sort()).toEqual([ID, OTHER_ID].sort());
    expect(result.has(ID.toUpperCase())).toBe(false);
  });

  it('leaves out IDs that do not exist', async () => {
    const { service } = setup();

    const { result } = await inCallerTransaction(service, [ID, OTHER_ID], [{ id: ID, name: 'Mozzarella', unit: 'g', active: true }]);

    expect(result).toEqual(new Map([[ID, { name: 'Mozzarella', unit: 'g', active: true }]]));
    expect(result.has(OTHER_ID)).toBe(false);
  });

  it('sends no query for an empty list', async () => {
    const { driver, service } = setup();

    const { caller, result } = await inCallerTransaction(service, []);

    expect(result).toEqual(new Map());
    expect(caller.queries).toEqual([]);
    expect(driver.events).toEqual([]);
  });
});

describe('IngredientsService.getIngredient', () => {
  it('returns the ingredient by id', async () => {
    const { driver, service } = setup();
    driver.answer([row({ active: false, low_stock_threshold: '0' })]);

    await expect(service.getIngredient(ID)).resolves.toMatchObject({ id: ID, active: false, lowStockThreshold: 0 });
    expect(driver.queries[0]).toEqual({ sql: 'select * from "ingredients" where "id" = $1', parameters: [ID] });
  });

  it('answers 404 RESOURCE_NOT_FOUND for an unknown id', async () => {
    const { driver, service } = setup();
    driver.answer([]);

    expect(await problemOf(service.getIngredient(ID))).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
  });
});

describe('IngredientsService.listIngredients', () => {
  it('lists every ingredient by name without case, a page at a time', async () => {
    const { driver, service } = setup();
    driver.answer([{ total: '3' }], [row({ id: 'b', name: 'basil' }), row({ id: 'c', name: 'Cheese', active: false })]);

    const page = await service.listIngredients({ page: 1, size: 2 });

    expect(page.page).toEqual({ number: 1, size: 2, totalItems: 3, totalPages: 2 });
    expect(page.items.map((item) => [item.name, item.active])).toEqual([
      ['basil', true],
      ['Cheese', false],
    ]);
    expect(driver.queries[0]).toEqual({ sql: 'select count(*) as "total" from "ingredients"', parameters: [] });
    expect(driver.queries[1].sql).toBe(
      'select * from "ingredients" order by lower(name), "name", "id" limit $1 offset $2',
    );
    expect(driver.queries[1].parameters).toEqual([2, 0]);
  });

  it('filters by search without case, with LIKE wildcards as plain text, and by active', async () => {
    const { driver, service } = setup();
    driver.answer([{ total: '0' }], []);

    const page = await service.listIngredients({ page: 3, size: 20, search: '50%_off', active: false });

    expect(page).toEqual({ items: [], page: { number: 3, size: 20, totalItems: 0, totalPages: 0 } });
    expect(driver.queries[1].sql).toBe(
      'select * from "ingredients" where "name" ilike $1 and "active" = $2 order by lower(name), "name", "id" limit $3 offset $4',
    );
    expect(driver.queries[1].parameters).toEqual(['%50\\%\\_off%', false, 20, 40]);
  });

  it('ignores an empty search', async () => {
    const { driver, service } = setup();
    driver.answer([{ total: '0' }], []);

    await service.listIngredients({ page: 1, size: 20, search: '' });

    expect(driver.queries[0].sql).toBe('select count(*) as "total" from "ingredients"');
  });
});

describe('escapeLike', () => {
  it('escapes %, _ and the escape character', () => {
    expect(escapeLike('a\\b%c_d')).toBe('a\\\\b\\%c\\_d');
  });
});

const ACTOR = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const UPDATE_SQL =
  'update "ingredients" set "name" = $1, "unit" = $2, "low_stock_threshold" = $3, "active" = $4, "updated_at" = now() where "id" = $5 and "unit" = $6 and "active" = $7 returning *';

describe('IngredientsService.updateIngredient', () => {
  const input = { name: '  Mozzarella di bufala ', unit: 'g' as const, lowStockThreshold: 250, active: true };

  it('replaces name, threshold and active without a stock check when the unit stays the same', async () => {
    const { driver, stockRecords, audit, service } = setup();
    driver.answer([{ unit: 'g', active: true }], [row({ name: 'Mozzarella di bufala', low_stock_threshold: '250' })]);

    const updated = await service.updateIngredient(ID, input, ACTOR);

    expect(updated).toMatchObject({ id: ID, name: 'Mozzarella di bufala', unit: 'g', lowStockThreshold: 250, active: true });
    expect(driver.queries[0]).toEqual({ sql: 'select "unit", "active" from "ingredients" where "id" = $1', parameters: [ID] });
    expect(driver.queries[1]).toEqual({ sql: UPDATE_SQL, parameters: ['Mozzarella di bufala', 'g', 250, true, ID, 'g', true] });
    expect(stockRecords.isStockInUse).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(stockRecords.createStockRecord).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'release', 'commit']);
    expect(driver.queries.some((query) => query.sql.includes('inventory'))).toBe(false);
  });

  it('checks the stock before updating when the unit changes', async () => {
    const { driver, stockRecords, service } = setup();
    driver.answer([{ unit: 'ml', active: true }], [row()]);

    await service.updateIngredient(ID, input, ACTOR);

    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'isStockInUse', 'query', 'release', 'commit']);
    const [tx, ingredientId] = stockRecords.isStockInUse.mock.calls[0];
    expect(tx.isTransaction).toBe(true);
    expect(ingredientId).toBe(ID);
    expect(driver.queries[1].parameters.slice(5)).toEqual(['ml', true]);
  });

  it('answers 409 RESOURCE_IN_USE for a unit change while there is stock, without updating', async () => {
    const { driver, service } = setup(undefined, { isStockInUse: () => Promise.resolve(true) });
    driver.answer([{ unit: 'ml', active: true }]);

    const problem = await problemOf(service.updateIngredient(ID, input, ACTOR));

    expect(problem).toMatchObject({ status: 409, code: 'RESOURCE_IN_USE' });
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'isStockInUse', 'rollback']);
  });

  it.each([
    ['uq_ingredients_name', 'the initial schema'],
    ['uq_ingredients_name_lower', 'the case-insensitive index (#180)'],
  ])('answers 409 DUPLICATE_RESOURCE for a violation of %s (%s) on rename, and rolls back', async (constraint) => {
    const { driver, audit, service } = setup();
    driver.answer([{ unit: 'g', active: false }], pgError('23505', constraint));

    const problem = await problemOf(service.updateIngredient(ID, input, ACTOR));

    expect(problem).toMatchObject({ status: 409, code: 'DUPLICATE_RESOURCE' });
    expect(problem.detail).toContain('"Mozzarella di bufala"');
    expect(audit.record).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'rollback']);
  });

  it.each([
    ['another error code with a name constraint', pgError('23514', 'uq_ingredients_name_lower')],
    ['a unique violation without a constraint name', pgError('23505')],
    ['a unique violation of another constraint', pgError('23505', 'pk_ingredients')],
  ])('passes on %s from the update unchanged, rolls back and writes no audit entry', async (_case, error) => {
    const { driver, audit, service } = setup();
    driver.answer([{ unit: 'g', active: false }], error);

    await expect(service.updateIngredient(ID, input, ACTOR)).rejects.toBe(error);
    expect(audit.record).not.toHaveBeenCalled();
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'rollback']);
  });

  it('writes INGREDIENT_DEACTIVATED in the same transaction when active changes to false', async () => {
    const { driver, audit, service } = setup();
    driver.answer([{ unit: 'g', active: true }], [row({ active: false })]);

    const updated = await service.updateIngredient(ID, { ...input, active: false }, ACTOR);

    expect(updated.active).toBe(false);
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'release', 'audit', 'commit']);
    const [tx, entry] = audit.record.mock.calls[0];
    expect(tx.isTransaction).toBe(true);
    expect(entry).toEqual({ action: 'INGREDIENT_DEACTIVATED', entityType: 'INGREDIENT', entityId: ID, actorId: ACTOR });
  });

  it('writes INGREDIENT_REACTIVATED when active changes to true', async () => {
    const { driver, audit, service } = setup();
    driver.answer([{ unit: 'g', active: false }], [row({ active: true })]);

    await service.updateIngredient(ID, input, ACTOR);

    expect(audit.record.mock.calls[0][1]).toMatchObject({ action: 'INGREDIENT_REACTIVATED', entityId: ID });
  });

  it('writes no audit entry when active stays false', async () => {
    const { driver, audit, service } = setup();
    driver.answer([{ unit: 'g', active: false }], [row({ active: false })]);

    await service.updateIngredient(ID, { ...input, active: false }, ACTOR);

    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rolls back the update when the audit entry cannot be written', async () => {
    const failure = new Error('audit insert failed');
    const { driver, service } = setup(undefined, { record: () => Promise.reject(failure) });
    driver.answer([{ unit: 'g', active: true }], [row({ active: false })]);

    await expect(service.updateIngredient(ID, { ...input, active: false }, ACTOR)).rejects.toBe(failure);
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'release', 'audit', 'rollback']);
  });

  it('answers 404 RESOURCE_NOT_FOUND for an unknown ingredient', async () => {
    const { driver, service } = setup();
    driver.answer([]);

    expect(await problemOf(service.updateIngredient(ID, input, ACTOR))).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'rollback']);
  });

  it('reads again and checks the stock when the unit changed between reading and updating', async () => {
    const { driver, stockRecords, service } = setup();
    // Read as g (no unit change), but another transaction changed it to ml before the update.
    driver.answer([{ unit: 'g', active: true }], [], [{ unit: 'ml', active: true }], [row()]);

    await service.updateIngredient(ID, input, ACTOR);

    // The missed update's savepoint is rolled back before the next attempt locks the stock row.
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'rollback to savepoint', 'savepoint', 'query', 'isStockInUse', 'query', 'release', 'commit']);
    expect(stockRecords.isStockInUse).toHaveBeenCalledTimes(1);
    expect(driver.queries[3].parameters.slice(5)).toEqual(['ml', true]);
  });

  it('uses one savepoint per attempt and releases it after a successful update', async () => {
    const { driver, service } = setup();
    driver.answer([{ unit: 'g', active: true }], [], [{ unit: 'g', active: true }], [row()]);

    await service.updateIngredient(ID, input, ACTOR);

    expect(driver.savepoints).toEqual([
      'savepoint ingredient_attempt',
      'rollback to savepoint ingredient_attempt',
      'savepoint ingredient_attempt',
      'release savepoint ingredient_attempt',
    ]);
  });

  it('runs the whole transaction again after a deadlock (40P01) while locking the stock row', async () => {
    const { driver, stockRecords, service } = setup(undefined, {
      isStockInUse: jest
        .fn<ReturnType<StockRecords['isStockInUse']>, Parameters<StockRecords['isStockInUse']>>()
        .mockRejectedValueOnce(pgError('40P01'))
        .mockResolvedValue(false),
    });
    driver.answer([{ unit: 'ml', active: true }], [{ unit: 'ml', active: true }], [row()]);

    await expect(service.updateIngredient(ID, input, ACTOR)).resolves.toMatchObject({ id: ID, unit: 'g' });
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'isStockInUse', 'rollback', 'begin', 'savepoint', 'query', 'isStockInUse', 'query', 'release', 'commit']);
    expect(stockRecords.isStockInUse).toHaveBeenCalledTimes(2);
  });

  it('answers 503 SERVICE_UNAVAILABLE when every attempt of the transaction deadlocks', async () => {
    const { driver, service } = setup();
    driver.answer(pgError('40P01'), pgError('40P01'), pgError('40P01'));

    expect(await problemOf(service.updateIngredient(ID, input, ACTOR))).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    expect(driver.events.filter((event) => event === 'begin')).toHaveLength(3);
    expect(driver.events.filter((event) => event === 'commit')).toHaveLength(0);
  });

  it('gives up and rolls back when the ingredient keeps changing', async () => {
    const { driver, service } = setup();
    driver.answer([{ unit: 'g', active: true }], [], [{ unit: 'g', active: true }], [], [{ unit: 'g', active: true }], []);

    await expect(service.updateIngredient(ID, input, ACTOR)).rejects.toThrow('kept changing');
    expect(driver.events.at(-1)).toBe('rollback');
  });

  it('applies the create rules to the name and threshold before a transaction starts', async () => {
    const { driver, service } = setup();

    expect(await problemOf(service.updateIngredient(ID, { ...input, name: '   ' }, ACTOR))).toMatchObject({
      status: 422,
      errors: [{ field: 'name' }],
    });
    expect(await problemOf(service.updateIngredient(ID, { ...input, lowStockThreshold: Number.NaN }, ACTOR))).toMatchObject({
      status: 422,
      errors: [{ field: 'lowStockThreshold' }],
    });
    expect(driver.events).toEqual([]);
  });
});

describe('IngredientsService.deactivateIngredient', () => {
  const DEACTIVATE_SQL =
    'update "ingredients" set "active" = $1, "updated_at" = now() where "id" = $2 and "active" = $3 returning *';

  it('sets active to false and writes INGREDIENT_DEACTIVATED in the same transaction', async () => {
    const { driver, audit, stockRecords, service } = setup();
    driver.answer([row({ active: false })]);

    const result = await service.deactivateIngredient(ID, ACTOR);

    expect(result.active).toBe(false);
    expect(driver.queries[0]).toEqual({ sql: DEACTIVATE_SQL, parameters: [false, ID, true] });
    expect(audit.record.mock.calls[0][1]).toEqual({
      action: 'INGREDIENT_DEACTIVATED',
      entityType: 'INGREDIENT',
      entityId: ID,
      actorId: ACTOR,
    });
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'release', 'audit', 'commit']);
    expect(stockRecords.isStockInUse).not.toHaveBeenCalled();
  });

  it('returns an inactive ingredient unchanged, without an audit entry', async () => {
    const { driver, audit, service } = setup();
    driver.answer([], [row({ active: false })]);

    await expect(service.deactivateIngredient(ID, ACTOR)).resolves.toMatchObject({ id: ID, active: false });
    expect(audit.record).not.toHaveBeenCalled();
    expect(driver.queries[1].sql).toBe('select * from "ingredients" where "id" = $1');
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'release', 'commit']);
  });

  it('answers 404 RESOURCE_NOT_FOUND for an unknown ingredient', async () => {
    const { driver, service } = setup();
    driver.answer([], []);

    expect(await problemOf(service.deactivateIngredient(ID, ACTOR))).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'rollback']);
  });

  it('rolls back the deactivation when the audit entry cannot be written', async () => {
    const failure = new Error('audit insert failed');
    const { driver, service } = setup(undefined, { record: () => Promise.reject(failure) });
    driver.answer([row({ active: false })]);

    await expect(service.deactivateIngredient(ID, ACTOR)).rejects.toBe(failure);
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'release', 'audit', 'rollback']);
  });

  it('runs the deactivation again after a deadlock (40P01)', async () => {
    const { driver, audit, service } = setup();
    driver.answer(pgError('40P01'), [row({ active: false })]);

    await expect(service.deactivateIngredient(ID, ACTOR)).resolves.toMatchObject({ active: false });
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'rollback', 'begin', 'savepoint', 'query', 'release', 'audit', 'commit']);
  });

  it('tries again when the ingredient was reactivated in between', async () => {
    const { driver, audit, service } = setup();
    driver.answer([], [row({ active: true })], [row({ active: false })]);

    await expect(service.deactivateIngredient(ID, ACTOR)).resolves.toMatchObject({ active: false });
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(driver.events).toEqual(['begin', 'savepoint', 'query', 'query', 'rollback to savepoint', 'savepoint', 'query', 'release', 'audit', 'commit']);
  });
});
