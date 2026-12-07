import { describe, expect, it, vi } from 'vitest';
import { createHttpOrdersService } from './httpOrdersService';
import { listOrdersSearchParams, statusesOf } from './listOrdersQuery';
import { createMockOrdersService } from './mock/mockOrdersService';
import { figmaSampleOrders } from './mock/sampleOrders';
import type { OrderStatus } from './types';

describe('statusesOf', () => {
  it('turns one status or a list into a list without repeats, and keeps "no filter" as undefined', () => {
    expect(statusesOf({ status: 'PENDING' })).toEqual(['PENDING']);
    expect(statusesOf({ status: ['READY', 'PENDING', 'READY'] })).toEqual(['READY', 'PENDING']);
    expect(statusesOf({})).toBeUndefined();
  });

  it('rejects an empty list instead of treating it as "every status"', () => {
    expect(() => statusesOf({ status: [] })).toThrow(RangeError);
  });

  it('rejects an empty list the same way in the mock and over HTTP', async () => {
    const query = { status: [] as OrderStatus[], sort: 'createdAt' as const, page: 1, size: 20 };
    const fetchImpl = vi.fn<typeof fetch>();
    const http = createHttpOrdersService({ baseUrl: '/v1', getAccessToken: () => 't', fetchImpl });
    const mock = createMockOrdersService({ orders: figmaSampleOrders() });
    const viaHttp = await http.listOrders(query).catch((e: unknown) => e);
    const viaMock = await mock.listOrders(query).catch((e: unknown) => e);
    expect(viaHttp).toBeInstanceOf(RangeError);
    expect(viaMock).toBeInstanceOf(RangeError);
    expect((viaMock as Error).message).toBe((viaHttp as Error).message);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('listOrdersSearchParams', () => {
  it('repeats status and adds createdBy, from and to only when set', () => {
    const params = listOrdersSearchParams({
      status: ['PENDING', 'PREPARING', 'READY'],
      sort: '-createdAt',
      page: 2,
      size: 20,
      createdBy: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
      from: '2026-12-03T00:00:00+03:00',
      to: '2026-12-04T00:00:00Z',
    });
    expect(params.getAll('status')).toEqual(['PENDING', 'PREPARING', 'READY']);
    expect(params.toString()).toBe(
      'status=PENDING&status=PREPARING&status=READY&sort=-createdAt&page=2&size=20' +
        '&createdBy=3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01&from=2026-12-03T00%3A00%3A00%2B03%3A00&to=2026-12-04T00%3A00%3A00Z',
    );
    expect(params.get('from')).toBe('2026-12-03T00:00:00+03:00');
  });

  it('keeps the kitchen query as it was, and sends no status when there is no filter', () => {
    expect(listOrdersSearchParams({ status: 'READY', sort: '-createdAt', page: 1, size: 100 }).toString()).toBe(
      'status=READY&sort=-createdAt&page=1&size=100',
    );
    expect(listOrdersSearchParams({ sort: 'createdAt', page: 1, size: 20 }).toString()).toBe('sort=createdAt&page=1&size=20');
  });
});
