import type { CompiledQuery } from 'kysely';
import { kyselyReturning } from '../../test/support/fake-kysely';
import type { AuditEntry } from './audit-entry';
import { AuditService } from './audit.service';

const ACTOR = '6f1c2b1e-0d7a-4c38-9a53-6f0f6b0f2a11';
const ENTITY = '0b8e5e7a-3c1d-4f2a-8f6e-2d5c9a7b1e44';
const AUDIT_ID = '9d4a7c2e-1b3f-4e5d-8a6b-7c9d0e1f2a33';

/** Runs `record()` in a transaction of a fake Kysely and returns the id and the INSERT. */
async function recordEntry(entry: AuditEntry) {
  const queries: CompiledQuery[] = [];
  const db = kyselyReturning((query) => {
    queries.push(query);
    return [{ id: AUDIT_ID }];
  });
  const id = await db.transaction().execute((tx) => new AuditService().record(tx, entry));
  const insert = queries.find((query) => query.sql.startsWith('insert into "audit_logs"'));
  return { id, insert };
}

describe('AuditService.record', () => {
  it('inserts one audit_logs row and returns its id', async () => {
    const { id, insert } = await recordEntry({
      action: 'ORDER_LATE_CANCELLED',
      entityType: 'ORDER',
      entityId: ENTITY,
      actorId: ACTOR,
      previousStatus: 'READY',
      reason: 'Wrong table',
      details: { tableLabel: 'T4' },
    });

    expect(id).toBe(AUDIT_ID);
    expect(insert?.sql).toBe(
      'insert into "audit_logs" ("action", "actor_id", "entity_type", "entity_id", "previous_status", "reason", "details") ' +
        'values ($1, $2, $3, $4, $5, $6, $7) returning "id"',
    );
    expect(insert?.parameters).toEqual([
      'ORDER_LATE_CANCELLED',
      ACTOR,
      'ORDER',
      ENTITY,
      'READY',
      'Wrong table',
      { tableLabel: 'T4' },
    ]);
  });

  it('leaves occurred_at to the database default (the transaction time)', async () => {
    const { insert } = await recordEntry({
      action: 'RECIPE_UPDATED',
      entityType: 'MENU_ITEM',
      entityId: ENTITY,
      actorId: ACTOR,
    });

    expect(insert?.sql).not.toContain('occurred_at');
  });

  it('writes null for an optional reason that is not given, and an empty details object', async () => {
    const { insert } = await recordEntry({
      action: 'ORDER_CANCELLED',
      entityType: 'ORDER',
      entityId: ENTITY,
      actorId: ACTOR,
      previousStatus: 'PENDING',
    });

    expect(insert?.parameters).toEqual(['ORDER_CANCELLED', ACTOR, 'ORDER', ENTITY, 'PENDING', null, {}]);
  });

  it('writes null for previous_status on entries that are not about orders', async () => {
    const { insert } = await recordEntry({
      action: 'STOCK_ADJUSTED',
      entityType: 'INGREDIENT',
      entityId: ENTITY,
      actorId: ACTOR,
      reason: 'WASTE',
      details: { quantityDelta: '-250' },
    });

    expect(insert?.parameters).toEqual([
      'STOCK_ADJUSTED',
      ACTOR,
      'INGREDIENT',
      ENTITY,
      null,
      'WASTE',
      { quantityDelta: '-250' },
    ]);
  });
});
