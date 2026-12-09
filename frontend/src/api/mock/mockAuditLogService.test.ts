import { describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '../types';
import { createMockAuditLogService } from './mockAuditLogService';

const actor = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };

function entry(id: string, occurredAt: string, extra: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return { id, action: 'STOCK_ADJUSTED', actor, entityType: 'INGREDIENT', entityId: 'i-1', occurredAt, ...extra };
}

const entries = [
  entry('a-1', '2026-12-07T09:00:00Z'),
  entry('a-3', '2026-12-07T11:00:00Z', { action: 'ORDER_LATE_CANCELLED', entityType: 'ORDER', entityId: 'o-1' }),
  entry('a-2', '2026-12-07T10:00:00Z'),
];

describe('createMockAuditLogService', () => {
  it('returns entries newest first with page metadata', async () => {
    const service = createMockAuditLogService({ entries });
    const page = await service.listAuditLogs({ page: 1, size: 2 });
    expect(page.items.map((item) => item.id)).toEqual(['a-3', 'a-2']);
    expect(page.page).toEqual({ number: 1, size: 2, totalItems: 3, totalPages: 2 });
    expect((await service.listAuditLogs({ page: 2, size: 2 })).items.map((item) => item.id)).toEqual(['a-1']);
  });

  it('applies action, entityId and the from (inclusive) / to (exclusive) range', async () => {
    const service = createMockAuditLogService({ entries });
    expect((await service.listAuditLogs({ page: 1, size: 20, action: 'ORDER_LATE_CANCELLED' })).items.map((item) => item.id)).toEqual(['a-3']);
    expect((await service.listAuditLogs({ page: 1, size: 20, entityId: 'i-1' })).items.map((item) => item.id)).toEqual(['a-2', 'a-1']);
    const range = await service.listAuditLogs({ page: 1, size: 20, from: '2026-12-07T10:00:00Z', to: '2026-12-07T11:00:00Z' });
    expect(range.items.map((item) => item.id)).toEqual(['a-2']);
  });

  it('rejects an invalid page size like the API (400 VALIDATION_FAILED)', async () => {
    const service = createMockAuditLogService({ entries });
    await expect(service.listAuditLogs({ page: 1, size: 101 })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });

  it('returns copies, so callers cannot change its data', async () => {
    const service = createMockAuditLogService({ entries });
    const first = await service.listAuditLogs({ page: 1, size: 1 });
    first.items[0]!.action = 'ORDER_CANCELLED';
    expect((await service.listAuditLogs({ page: 1, size: 1 })).items[0]!.action).toBe('ORDER_LATE_CANCELLED');
  });
});
