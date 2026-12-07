import { Injectable } from '@nestjs/common';
import { pageOf, pageOffset, type Page, type PageRequest } from '../common/pagination/page';
import { DatabaseService } from '../database/database.service';
import type { AuditAction, AuditEntityType, JsonObject, OrderStatus } from '../database/database.types';
import type { UserSummary } from '../users/user-summary';

/** Filters of `GET /audit-logs`; all optional and combined with AND. */
export interface AuditLogListRequest extends PageRequest {
  action?: AuditAction;
  /** The affected order, ingredient, menu item or user. */
  entityId?: string;
  /** Entries at or after this time. */
  from?: Date;
  /** Entries before this time. */
  to?: Date;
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
    let query = this.database.db.selectFrom('audit_logs as a').innerJoin('users as u', 'u.id', 'a.actor_id');
    if (request.action !== undefined) {
      query = query.where('a.action', '=', request.action);
    }
    if (request.entityId !== undefined) {
      query = query.where('a.entity_id', '=', request.entityId);
    }
    if (request.from !== undefined) {
      query = query.where('a.occurred_at', '>=', request.from);
    }
    if (request.to !== undefined) {
      query = query.where('a.occurred_at', '<', request.to);
    }

    const [count, rows] = await Promise.all([
      query.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow(),
      query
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
        .execute(),
    ]);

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
  }
}
