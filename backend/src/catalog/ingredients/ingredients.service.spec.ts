import type { CompiledQuery, DatabaseConnection, Driver, QueryResult } from 'kysely';
import { ProblemException } from '../../common/problem/problem-details';
import { DatabaseService } from '../../database/database.service';
import { kyselyWith } from '../../../test/support/fake-kysely';
import type { IngredientRow } from './ingredient.mapper';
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

function setup(createStockRecord: StockRecords['createStockRecord'] = () => Promise.resolve()) {
  const driver = new ScriptedDriver();
  const stockRecords = { createStockRecord: jest.fn(createStockRecord) };
  const service = new IngredientsService(new DatabaseService(kyselyWith(driver)), stockRecords);
  return { driver, stockRecords, service };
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
