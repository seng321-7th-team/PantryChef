import type { NestExpressApplication } from '@nestjs/platform-express';
import { sql } from 'kysely';
import { StaffService } from '../../src/users/staff.service';
import { call, startApi } from '../support/api-app';
import { insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

describeWithDatabase('staff status and permission audit atomicity on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let app: NestExpressApplication | undefined;

  beforeAll(async () => {
    database = await createTestDatabase('staff_audit_rollback');
    app = await startApi(database.db);
  });

  afterAll(async () => {
    if (app) await app.close();
    else await database?.destroy();
  });

  it('S04 rolls back both staff changes and the first audit when the second audit fails', async () => {
    if (!app) throw new Error('Test API failed to start');
    const { db } = database;
    const manager = { id: await insertUser(db, 'MANAGER'), role: 'MANAGER' as const };
    const waiter = await insertUser(db, 'WAITER');
    await db.insertInto('user_permissions').values({ user_id: waiter, permission: 'ORDER_LATE_CANCEL' }).execute();

    const readState = async () => ({
      user: await db.selectFrom('users').selectAll().where('id', '=', waiter).executeTakeFirstOrThrow(),
      permissions: await db.selectFrom('user_permissions').selectAll().where('user_id', '=', waiter).execute(),
      audit: await db.selectFrom('audit_logs').selectAll().where('entity_id', '=', waiter).orderBy('id').execute(),
    });
    const before = await readState();
    expect(before.user.active).toBe(true);
    expect(before.permissions.map((row) => row.permission)).toEqual(['ORDER_LATE_CANCEL']);
    expect(before.audit).toEqual([]);
    const input = { active: false, permissions: [] };

    // The trigger is target-specific and fires only after the first audit and both business writes.
    await sql`
      CREATE FUNCTION s04_fail_permission_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM audit_logs WHERE entity_id = NEW.entity_id AND action = 'USER_STATUS_CHANGED'
        ) OR EXISTS (
          SELECT 1 FROM users WHERE id = NEW.entity_id AND active
        ) OR EXISTS (
          SELECT 1 FROM user_permissions WHERE user_id = NEW.entity_id
        ) THEN
          RAISE EXCEPTION 'S04 expected staff writes were not present';
        END IF;
        RAISE EXCEPTION 'S04 injected failure at second audit';
      END;
      $$
    `.execute(db);
    try {
      await sql`
        CREATE TRIGGER s04_fail_permission_audit BEFORE INSERT ON audit_logs
        FOR EACH ROW WHEN (NEW.entity_id = ${sql.lit(waiter)}::uuid AND NEW.action = 'USER_PERMISSIONS_CHANGED')
        EXECUTE FUNCTION s04_fail_permission_audit()
      `.execute(db);

      // Exercise the real Manager endpoint, including its authorization and error mapping.
      const response = await call(app, manager, 'put', `/users/${waiter}`, input);
      expect(response.status).toBe(500);
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
      expect(await readState()).toEqual(before);

      // The service preserves the PostgreSQL error, proving the injection reached the second audit.
      await expect(app.get(StaffService).updateUser(waiter, input, manager.id)).rejects.toMatchObject({
        code: 'P0001', message: 'S04 injected failure at second audit',
      });
      expect(await readState()).toEqual(before);
    } finally {
      await sql`DROP TRIGGER IF EXISTS s04_fail_permission_audit ON audit_logs`.execute(db);
      await sql`DROP FUNCTION s04_fail_permission_audit()`.execute(db);
    }

    const retried = await call(app, manager, 'put', `/users/${waiter}`, input);
    expect(retried.status).toBe(200);
    expect(retried.body).toMatchObject({ id: waiter, active: false, permissions: [] });
    const after = await readState();
    expect(after.user.active).toBe(false);
    expect(after.permissions).toEqual([]);
    // Audit IDs are random UUIDs, and both entries share a transaction timestamp.
    const audit = after.audit.map((entry) => ({ action: entry.action, actor: entry.actor_id, details: entry.details }));
    expect(audit).toHaveLength(2);
    expect(audit).toEqual(expect.arrayContaining([
      { action: 'USER_STATUS_CHANGED', actor: manager.id, details: { previousActive: true, active: false } },
      { action: 'USER_PERMISSIONS_CHANGED', actor: manager.id, details: { previousPermissions: ['ORDER_LATE_CANCEL'], permissions: [] } },
    ]));
  });
});
