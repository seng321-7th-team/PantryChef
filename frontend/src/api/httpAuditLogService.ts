import { auditLogSearchParams, type AuditLogService } from './auditLogService';
import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import { isPageEnvelope } from './inventoryService';
import type { AuditLogPage } from './types';

/**
 * `GET /audit-logs` through the shared client, so a session passes the same token, request identity
 * and 401 handling as for the other services. The page envelope is checked as for the inventory reads.
 */
export function createHttpAuditLogService(options: HttpClientOptions): AuditLogService {
  const { request } = createHttpClient(options);
  return {
    async listAuditLogs(query, requestOptions) {
      const body = await request<AuditLogPage>(`/audit-logs?${auditLogSearchParams(query).toString()}`, { method: 'GET' }, requestOptions?.signal);
      if (!isPageEnvelope(body)) throw new UnexpectedResponseError(200, 'Expected a page with items and page metadata');
      return body;
    },
  };
}
