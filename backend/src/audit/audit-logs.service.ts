import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { pageOf, pageOffset, type Page, type PageRequest } from '../common/pagination/page';
import { DatabaseService } from '../database/database.service';
import type { AuditAction, AuditEntityType, JsonObject, OrderStatus } from '../database/database.types';
import { readSnapshot } from '../database/snapshot';
import type { UserSummary } from '../users/users.service';

/** Filters of `GET /audit-logs`; all optional and combined with AND. */
export interface AuditLogListRequest extends PageRequest {
  action?: AuditAction;
  /** The affected order, ingredient, menu item or user. */
  entityId?: string;
  /** Entries at or after this RFC 3339 date-time. */
  from?: string;
  /** Entries before this RFC 3339 date-time. */
  to?: string;
}

/** `AuditLogEntry` in api/openapi.yaml. */
export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  actor: UserSummary;
  entityType: AuditEntityType;
  entityId: string;
  previousStatus?: OrderStatus;
  reason?: string;
  details: JsonObject;
  occurredAt: string;
}

/** `AuditLogPage` in api/openapi.yaml. */
export type AuditLogPage = Page<AuditLogEntry>;

/**
 * Reads the audit log for `GET /audit-logs` (MANAGER, S3-38). Entries are written only by
 * `AuditService.record()` inside the operation they describe; there is no API to change or
 * delete them. Kept apart from AuditService, which other modules call inside their own
 * transactions and which needs no database handle of its own.
 */
@Injectable()
export class AuditLogsService {
  constructor(private readonly database: DatabaseService) {}

  /** Newest first. A filter for an unknown entity gives an empty page. */
  async listAuditLogs(request: AuditLogListRequest): Promise<AuditLogPage> {
    return readSnapshot(this.database.db, async (tx) => {
      let query = tx.selectFrom('audit_logs as a').innerJoin('users as u', 'u.id', 'a.actor_id');
      if (request.action !== undefined) {
        query = query.where('a.action', '=', request.action);
      }
      if (request.entityId !== undefined) {
        query = query.where('a.entity_id', '=', request.entityId);
      }
      if (request.from !== undefined) {
        query = query.where('a.occurred_at', '>=', sql<Date>`${request.from}::timestamptz`);
      }
      if (request.to !== undefined) {
        query = query.where('a.occurred_at', '<', sql<Date>`${request.to}::timestamptz`);
      }

      const count = await query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
      const rows = await query
        .select([
          'a.id',
          'a.action',
          'a.entity_type',
          'a.entity_id',
          'a.previous_status',
          'a.reason',
          'a.details',
          'a.occurred_at',
          'u.id as user_id',
          'u.username',
          'u.full_name',
        ])
        // Entries of one transaction share occurred_at; the id keeps the pages stable.
        .orderBy('a.occurred_at', 'desc')
        .orderBy('a.id', 'desc')
        .limit(request.size)
        .offset(pageOffset(request))
        .execute();

      const items = rows.map((row): AuditLogEntry => ({
        id: row.id,
        action: row.action,
        actor: {
          id: row.user_id,
          username: row.username,
          fullName: row.full_name,
        },
        entityType: row.entity_type,
        entityId: row.entity_id,
        ...(row.previous_status !== null && {
          previousStatus: row.previous_status,
        }),
        ...(row.reason !== null && { reason: row.reason }),
        details: row.details,
        occurredAt: row.occurred_at.toISOString(),
      }));
      return pageOf(items, request, Number(count.total));
    });
  }
}
