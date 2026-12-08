import type { AuditLogService, ListAuditLogsQuery } from '../auditLogService';
import { ApiProblemError } from '../errors';
import type { RequestOptions } from '../ordersService';
import type { AuditLogEntry } from '../types';
import { wait } from './wait';

export interface MockAuditLogServiceOptions {
  entries: AuditLogEntry[];
  latencyMs?: number;
}

function invalidQuery(query: ListAuditLogsQuery): ApiProblemError | null {
  if (Number.isInteger(query.page) && query.page >= 1 && Number.isInteger(query.size) && query.size >= 1 && query.size <= 100) {
    return null;
  }
  return new ApiProblemError(400, {
    type: 'about:blank',
    title: 'Validation failed',
    status: 400,
    code: 'VALIDATION_FAILED',
    errors: [{ field: 'size', message: 'page must be at least 1 and size between 1 and 100' }],
  });
}

/**
 * In-memory stand-in for `GET /audit-logs`. It applies the contract's filters (`action`, `entityId`,
 * `from` inclusive, `to` exclusive), returns entries newest first and pages them. It doesn't check
 * roles, and its answers are not evidence of the real API.
 */
export function createMockAuditLogService(options: MockAuditLogServiceOptions): AuditLogService {
  const entries = structuredClone(options.entries).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const latency = options.latencyMs ?? 0;

  return {
    async listAuditLogs(query: ListAuditLogsQuery, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const invalid = invalidQuery(query);
      if (invalid) throw invalid;
      const from = query.from === undefined ? undefined : Date.parse(query.from);
      const to = query.to === undefined ? undefined : Date.parse(query.to);
      const rows = entries.filter((entry) => {
        const at = Date.parse(entry.occurredAt);
        return (
          (query.action === undefined || entry.action === query.action) &&
          (query.entityId === undefined || entry.entityId === query.entityId) &&
          (from === undefined || at >= from) &&
          (to === undefined || at < to)
        );
      });
      const start = (query.page - 1) * query.size;
      return {
        items: structuredClone(rows.slice(start, start + query.size)),
        page: { number: query.page, size: query.size, totalItems: rows.length, totalPages: Math.ceil(rows.length / query.size) },
      };
    },
  };
}
