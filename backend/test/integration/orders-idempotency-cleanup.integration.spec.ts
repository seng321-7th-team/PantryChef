import { Logger } from '@nestjs/common';
import { sql, type Kysely } from 'kysely';
import { DatabaseService } from '../../src/database/database.service';
import type { Database } from '../../src/database/database.types';
import { IdempotencyCleanupService } from '../../src/orders/idempotency/idempotency-cleanup.service';
import { createMigratedSchema, describeWithDatabase, type MigratedSchema } from '../support/integration-schema';

/**
 * IdempotencyCleanupService on a real PostgreSQL server (S3-16 plan §10, item 13): records
 * older than 24 hours by the database clock are deleted and younger ones stay, whatever their
 * user or operation scope. Uses its own schema, like initial-schema.integration.spec.ts.
 */

const ORDER_SCOPE = 'POST /orders';
const STATUS_SCOPE = 'PATCH /orders/{orderId}/status';

interface RecordKey {
  user_id: string;
  operation_scope: string;
  idempotency_key: string;
}

describeWithDatabase('IdempotencyCleanupService on PostgreSQL', () => {
  jest.setTimeout(30_000);

  let schema: MigratedSchema;
  let db: Kysely<Database>;
  let service: IdempotencyCleanupService;
  let log: jest.SpyInstance;
  const users = { first: '', second: '' };

  beforeAll(async () => {
    schema = await createMigratedSchema('idem_cleanup');
    db = schema.db;
    for (const key of Object.keys(users) as (keyof typeof users)[]) {
      ({ id: users[key] } = await db
        .insertInto('users')
        .values({
          username: `it.cleanup.${key}`,
          full_name: `Cleanup ${key}`,
          password_hash: 'not-a-real-hash',
          role: 'WAITER',
        })
        .returning('id')
        .executeTakeFirstOrThrow());
    }
    service = new IdempotencyCleanupService(new DatabaseService(db));
  });

  afterAll(async () => {
    await schema?.drop();
  });

  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    await db.deleteFrom('idempotency_records').execute();
  });

  /** A completed record created `age` ago by the database clock, e.g. '24 hours 1 second'. */
  async function insertRecord(userId: string, scope: string, key: string, age: string): Promise<void> {
    await db
      .insertInto('idempotency_records')
      .values({
        user_id: userId,
        operation_scope: scope,
        idempotency_key: key,
        request_hash: Buffer.alloc(32, 7),
        state: 'COMPLETED',
        response_status: 201,
        created_at: sql<Date>`now() - ${age}::interval`,
        completed_at: sql<Date>`now() - ${age}::interval`,
      })
      .execute();
  }

  async function remainingRecords(): Promise<RecordKey[]> {
    return db
      .selectFrom('idempotency_records')
      .select(['user_id', 'operation_scope', 'idempotency_key'])
      .orderBy('user_id')
      .orderBy('operation_scope')
      .orderBy('idempotency_key')
      .execute();
  }

  it('deletes a record created 24 hours and 1 second ago and keeps one created 23 hours 59 minutes ago', async () => {
    await insertRecord(users.first, ORDER_SCOPE, 'expired-key-01', '24 hours 1 second');
    await insertRecord(users.first, ORDER_SCOPE, 'recent-key-01', '23 hours 59 minutes');

    await expect(service.runOnce()).resolves.toBe(1);

    expect(await remainingRecords()).toEqual([
      { user_id: users.first, operation_scope: ORDER_SCOPE, idempotency_key: 'recent-key-01' },
    ]);
    expect(log).toHaveBeenCalledWith('Deleted 1 idempotency record(s) older than 24 hours.');
  });

  it('applies the same rule to every user and operation scope', async () => {
    // The same two keys for both users and both scopes: one expired, one recent.
    for (const userId of [users.first, users.second]) {
      for (const scope of [ORDER_SCOPE, STATUS_SCOPE]) {
        await insertRecord(userId, scope, 'expired-key-01', '24 hours 1 second');
        await insertRecord(userId, scope, 'recent-key-01', '23 hours 59 minutes');
      }
    }

    await expect(service.runOnce()).resolves.toBe(4);

    const expected: RecordKey[] = [];
    for (const userId of [users.first, users.second].sort()) {
      for (const scope of [ORDER_SCOPE, STATUS_SCOPE].sort()) {
        expected.push({ user_id: userId, operation_scope: scope, idempotency_key: 'recent-key-01' });
      }
    }
    expect(await remainingRecords()).toEqual(expected);

    // A second run finds nothing more to delete.
    await expect(service.runOnce()).resolves.toBe(0);
    expect(await remainingRecords()).toHaveLength(4);
  });

  it('uses the database clock, not the API clock', async () => {
    await insertRecord(users.first, ORDER_SCOPE, 'expired-key-01', '24 hours 1 second');
    await insertRecord(users.second, STATUS_SCOPE, 'recent-key-01', '23 hours 59 minutes');

    // Only Date is faked, two years ahead; pg and Kysely keep their real timers.
    jest.useFakeTimers({
      now: Date.now() + 2 * 365 * 24 * 60 * 60 * 1000,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    expect(new Date().getUTCFullYear()).toBeGreaterThanOrEqual(2028);

    await expect(service.runOnce()).resolves.toBe(1);

    expect(await remainingRecords()).toEqual([
      { user_id: users.second, operation_scope: STATUS_SCOPE, idempotency_key: 'recent-key-01' },
    ]);
  });
});
