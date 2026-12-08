import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, UnexpectedResponseError } from './errors';
import { createHttpAuditLogService } from './httpAuditLogService';
import type { AuditLogPage } from './types';

// The HTTP adapter with scripted fetch answers; no API is called.

const auditPage: AuditLogPage = {
  items: [
    {
      id: '00000000-0000-4000-8000-000000000701',
      action: 'ORDER_LATE_CANCELLED',
      actor: { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' },
      entityType: 'ORDER',
      entityId: '00000000-0000-4000-9000-000000001041',
      previousStatus: 'PREPARING',
      reason: 'Guest left',
      occurredAt: '2026-12-07T12:00:00Z',
    },
  ],
  page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function setup(answer: () => Response) {
  const fetchImpl = vi.fn<typeof fetch>(async () => answer());
  const onUnauthorized = vi.fn();
  const service = createHttpAuditLogService({ baseUrl: '/v1', getAccessToken: () => 'jwt', onUnauthorized, fetchImpl });
  const sent = () => {
    const [input, init] = fetchImpl.mock.calls[0]!;
    return { url: String(input), method: init?.method, authorization: new Headers(init?.headers).get('Authorization') };
  };
  return { service, onUnauthorized, sent };
}

describe('createHttpAuditLogService', () => {
  it('reads GET /audit-logs with page and size and the session token', async () => {
    const { service, sent } = setup(() => json(auditPage));
    await expect(service.listAuditLogs({ page: 1, size: 20 })).resolves.toEqual(auditPage);
    expect(sent()).toEqual({ url: '/v1/audit-logs?page=1&size=20', method: 'GET', authorization: 'Bearer jwt' });
  });

  it('sends the contract filters that are set', async () => {
    const { service, sent } = setup(() => json(auditPage));
    await service.listAuditLogs({
      page: 2,
      size: 10,
      action: 'STOCK_ADJUSTED',
      entityId: '00000000-0000-4000-8000-000000000001',
      from: '2026-12-07T00:00:00+03:00',
    });
    expect(sent().url).toBe(
      '/v1/audit-logs?page=2&size=10&action=STOCK_ADJUSTED&entityId=00000000-0000-4000-8000-000000000001&from=2026-12-07T00%3A00%3A00%2B03%3A00',
    );
  });

  it('passes a 401 to the session handler and rejects a 403 without it', async () => {
    const unauthorized = setup(() => problem(401, 'UNAUTHENTICATED'));
    await expect(unauthorized.service.listAuditLogs({ page: 1, size: 20 })).rejects.toBeInstanceOf(ApiProblemError);
    expect(unauthorized.onUnauthorized).toHaveBeenCalledTimes(1);

    const forbidden = setup(() => problem(403, 'FORBIDDEN'));
    await expect(forbidden.service.listAuditLogs({ page: 1, size: 20 })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(forbidden.onUnauthorized).not.toHaveBeenCalled();
  });

  it.each([
    ['an object without items', { page: auditPage.page }],
    ['items without page metadata', { items: [] }],
  ])('rejects %s as an unreadable answer', async (_label, body) => {
    const { service } = setup(() => json(body));
    await expect(service.listAuditLogs({ page: 1, size: 20 })).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
