import type { RequestOptions } from './ordersService';
import type { AuditAction, AuditLogPage } from './types';

/** Query of `GET /audit-logs` (MANAGER, newest first). */
export interface ListAuditLogsQuery {
  page: number;
  size: number;
  action?: AuditAction;
  entityId?: string;
  /** Inclusive date-time with offset. */
  from?: string;
  /** Exclusive date-time with offset. */
  to?: string;
}

/** The audit log read of the manager's Orders & audit screen. Implementations: HTTP adapter and in-memory mock. */
export interface AuditLogService {
  listAuditLogs(query: ListAuditLogsQuery, options?: RequestOptions): Promise<AuditLogPage>;
}

/** Only the parameters that are set, in contract order. */
export function auditLogSearchParams(query: ListAuditLogsQuery): URLSearchParams {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  for (const key of ['action', 'entityId', 'from', 'to'] as const) {
    const value = query[key];
    if (value !== undefined) params.set(key, value);
  }
  return params;
}
