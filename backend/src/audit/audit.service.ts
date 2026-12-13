import { Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { Database } from '../database/database.types';
import type { AuditEntry } from './audit-entry';

/**
 * Writes the immutable audit entries for sensitive operations (ADR-002, `audit_logs`).
 *
 * `record()` always runs inside the caller's transaction, so the entry is saved together with
 * the change it describes, or not at all. It never opens, commits or rolls back a transaction,
 * and database errors are not caught: the caller's whole operation rolls back.
 */
@Injectable()
export class AuditService {
  /** Inserts one audit entry and returns its id. */
  async record(tx: Transaction<Database>, entry: AuditEntry): Promise<string> {
    const row = await tx
      .insertInto('audit_logs')
      .values({
        action: entry.action,
        actor_id: entry.actorId,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        previous_status: 'previousStatus' in entry ? entry.previousStatus : null,
        reason: 'reason' in entry && entry.reason !== undefined ? entry.reason : null,
        details: entry.details ?? {},
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }
}
