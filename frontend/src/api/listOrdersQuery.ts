import type { ListOrdersQuery, OrderStatus } from './types';

/**
 * The statuses of a query as a list without repeats, in the given order, or `undefined` when the
 * query has no status filter. An empty list is rejected: sending no `status` parameter would
 * return orders of every status, the opposite of an empty selection.
 */
export function statusesOf(query: Pick<ListOrdersQuery, 'status'>): OrderStatus[] | undefined {
  if (query.status === undefined) return undefined;
  const list: readonly OrderStatus[] = typeof query.status === 'string' ? [query.status] : query.status;
  if (list.length === 0) throw new RangeError('ListOrdersQuery.status must not be an empty list');
  return [...new Set(list)];
}

/** `GET /orders` query string: repeated `status`, then `sort`, `page`, `size`, `createdBy`, `from`, `to`. */
export function listOrdersSearchParams(query: ListOrdersQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const status of statusesOf(query) ?? []) params.append('status', status);
  params.set('sort', query.sort);
  params.set('page', String(query.page));
  params.set('size', String(query.size));
  if (query.createdBy !== undefined) params.set('createdBy', query.createdBy);
  if (query.from !== undefined) params.set('from', query.from);
  if (query.to !== undefined) params.set('to', query.to);
  return params;
}
