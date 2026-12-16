import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { sql, type ControlledTransaction, type Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Database } from '../../src/database/database.types';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import { insertUser } from '../support/fixtures';
import { apiKysely } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';
import { waitUntilLockWaiters } from '../support/wait-for-lock';

/**
 * The last-active-manager rule of `PUT /users/{userId}` under concurrent requests (S4-16, #283,
 * decision D4; contract 0.5.0) on a real PostgreSQL server, through the whole HTTP pipeline.
 *
 * The service locks the target user (`FOR UPDATE`), then, when an active manager is deactivated,
 * every active manager in `id` order (`FOR UPDATE`), and counts them. To make two requests overlap,
 * the test first holds `FOR UPDATE` on the target rows itself: both requests stop at their first
 * lock, `waitUntilLockWaiters` sees both waiting (the API pool has an `application_name` of its
 * own), and only then does the test release the rows. No test sleeps for a fixed time.
 *
 * After the release each request holds its own target and wants the other's row: either one waits
 * for the other, or PostgreSQL ends one as a deadlock and `runInTransaction` runs it again. In both
 * cases the request that runs second counts the first one's change.
 */

const LABEL = 'users_race';
const APP_NAME = `pc_users_race_${process.pid}`;

describeWithDatabase('PUT /v1/users/{userId} with concurrent manager deactivations on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  const open: ControlledTransaction<Database>[] = [];

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    app = await startApi(apiKysely(LABEL, { maxConnections: 6, applicationName: APP_NAME }));
    server = app.getHttpServer();
  });

  beforeEach(async () => {
    // Test data only: every scenario starts without an active manager of an earlier scenario.
    await db.updateTable('users').set({ active: false }).where('role', '=', 'MANAGER').execute();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    // A failed test must not leave a lock behind for the next one.
    for (const trx of open.splice(0)) {
      if (!trx.isCommitted && !trx.isRolledBack) {
        await trx.rollback().execute();
      }
    }
    jest.restoreAllMocks();
  });

  // Closing the application also closes its pool (DatabaseModule).
  afterAll(async () => {
    await app?.close();
    await database?.destroy();
  });

  async function deactivate(callerId: string, targetId: string): Promise<request.Response> {
    const token = await signTestToken({ sub: callerId, role: 'MANAGER', permissions: [] });
    return request(server).put(`/v1/users/${targetId}`).set('Authorization', `Bearer ${token}`).send({ active: false });
  }

  /** Holds FOR UPDATE on the given users in a transaction of the test, until `release` is called. */
  async function holdRows(ids: string[]): Promise<{ release: () => Promise<void> }> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await sql`SELECT id FROM users WHERE id IN (${sql.join(ids)}) ORDER BY id FOR UPDATE`.execute(trx);
    return { release: () => trx.commit().execute().then(() => undefined) };
  }

  async function activeManagers(): Promise<string[]> {
    const rows = await db.selectFrom('users').select('id').where('role', '=', 'MANAGER').where('active', '=', true).orderBy('id').execute();
    return rows.map((row) => row.id);
  }

  async function statusEntries(ids: string[]) {
    return db
      .selectFrom('audit_logs')
      .select(['actor_id', 'entity_id', 'details'])
      .where('action', '=', 'USER_STATUS_CHANGED')
      .where('entity_id', 'in', ids)
      .execute();
  }

  it('two active managers deactivate each other at the same time: one succeeds, the other gets 409 LAST_ACTIVE_MANAGER', async () => {
    const first = await insertUser(db, 'MANAGER');
    const second = await insertUser(db, 'MANAGER');
    expect(await activeManagers()).toEqual([first, second].sort());

    const barrier = await holdRows([first, second]);
    const requests = [deactivate(first, second), deactivate(second, first)];
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: requests });
    await barrier.release();
    const responses = await Promise.all(requests);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const conflict = responses.find((response) => response.status === 409);
    expect(conflict?.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(conflict?.body).toMatchObject({
      type: '/problems/last-active-manager',
      status: 409,
      code: 'LAST_ACTIVE_MANAGER',
      detail: 'The last active manager cannot be deactivated.',
    });

    // Exactly one manager is left, and it is the one whose request succeeded.
    const winner = responses.findIndex((response) => response.status === 200);
    const [winnerId, loserId] = winner === 0 ? [first, second] : [second, first];
    expect(await activeManagers()).toEqual([winnerId]);
    expect(responses[winner].body).toMatchObject({ id: loserId, active: false });
    expect(await statusEntries([first, second])).toEqual([
      { actor_id: winnerId, entity_id: loserId, details: { previousActive: true, active: false } },
    ]);
  });

  it('with a third active manager, both concurrent deactivations succeed and one manager stays active', async () => {
    const keeper = await insertUser(db, 'MANAGER');
    const first = await insertUser(db, 'MANAGER');
    const second = await insertUser(db, 'MANAGER');

    const barrier = await holdRows([first, second]);
    const requests = [deactivate(first, second), deactivate(second, first)];
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: requests });
    await barrier.release();
    const responses = await Promise.all(requests);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await activeManagers()).toEqual([keeper]);
    expect(await statusEntries([first, second])).toHaveLength(2);
  });

  it('a request waiting on the managers lock re-checks the rows: a manager deactivated meanwhile is not counted', async () => {
    const caller = await insertUser(db, 'MANAGER');
    const target = await insertUser(db, 'MANAGER');

    // The test holds the caller's row. The request passes the account check (a plain read), locks
    // its target, then waits when it locks the active managers.
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await sql`SELECT id FROM users WHERE id = ${caller} FOR UPDATE`.execute(trx);
    const pending = deactivate(caller, target);
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [pending] });

    // Meanwhile another transaction deactivates the caller and commits.
    await sql`UPDATE users SET active = false WHERE id = ${caller}`.execute(trx);
    await trx.commit().execute();
    const response = await pending;

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'LAST_ACTIVE_MANAGER' });
    expect(await activeManagers()).toEqual([target]);
    expect(await statusEntries([caller, target])).toEqual([]);
  });
});
