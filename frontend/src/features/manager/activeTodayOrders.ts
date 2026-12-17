import { restaurantDayStart } from '../../api/restaurantDay';
import type { ListOrdersQuery, Order, OrderStatus } from '../../api/types';

/**
 * "Active & today's orders" of the manager (#135, decision of 11 Dec): Pending and Preparing orders
 * from every date, and Ready and Cancelled orders created during the current Europe/Istanbul day.
 * `from` in `GET /orders` applies to every status of a request, so these are two request groups:
 * `active` without `from` and `today` with `from` = the start of the restaurant day.
 */
export const ORDER_GROUPS = ['active', 'today'] as const;
export type OrderGroup = (typeof ORDER_GROUPS)[number];

export const GROUP_STATUSES: Record<OrderGroup, readonly OrderStatus[]> = {
  active: ['PENDING', 'PREPARING'],
  today: ['READY', 'CANCELLED'],
};

/**
 * One page of a group, newest first (`-createdAt`), as `GET /orders` sorts it. With `createdBy`,
 * only that user's orders (the waiter's Orders screen, #256).
 */
export function groupQuery(group: OrderGroup, page: number, size: number, now: Date, createdBy?: string): ListOrdersQuery {
  const query: ListOrdersQuery = { status: GROUP_STATUSES[group], sort: '-createdAt', page, size, ...(createdBy ? { createdBy } : {}) };
  return group === 'today' ? { ...query, from: restaurantDayStart(now) } : query;
}

/** The pages of one group loaded so far, in the server's order. */
export interface GroupData {
  orders: Order[];
  /** `page.totalItems` and `page.totalPages` of the group's last answer. */
  totalItems: number;
  totalPages: number;
  pagesLoaded: number;
}

export type GroupsData = Record<OrderGroup, GroupData>;

export const groupHasMore = (group: GroupData) => group.pagesLoaded < group.totalPages;

/** Workflow order; an order only moves forward, so the later status is the newer one. */
const PROGRESS: Record<OrderStatus, number> = { PENDING: 0, PREPARING: 1, READY: 2, CANCELLED: 3 };

/** Newest first by `createdAt`; orders created at the same instant by order number, then id. */
export function compareNewestFirst(a: Order, b: Order): number {
  return (
    Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.orderNumber - a.orderNumber || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

export interface MergedOrders {
  /** The orders that can be shown: a correct prefix of the whole list, newest first. */
  orders: Order[];
  /** Groups with more pages whose last loaded order limits what can be shown; Load more asks them. */
  blocking: OrderGroup[];
  /** Some group still has pages that are not loaded. */
  hasMore: boolean;
  /** Sum of the groups' `totalItems`. */
  totalItems: number;
}

/**
 * Merges the loaded pages of both groups into one list, newest first (a k-way merge).
 *
 * A group with more pages may still hold orders that sort before the ones loaded from the other
 * group, so only orders created strictly after the last loaded order of every such group are shown;
 * the rest wait for that group's next page. "Strictly" because the contract sorts by `createdAt`
 * only, so orders created at the same instant can be split across two pages in any order. Once a
 * group has no more pages it no longer limits the list.
 *
 * An order can be in both groups when its status changed between the two requests, or twice in one
 * group when the list moved between two pages; it is shown once, with the later status.
 */
export function mergeGroups(data: GroupsData): MergedOrders {
  const byId = new Map<string, Order>();
  for (const group of ORDER_GROUPS) {
    for (const order of data[group].orders) {
      const seen = byId.get(order.id);
      if (!seen || PROGRESS[order.status] > PROGRESS[seen.status]) byId.set(order.id, order);
    }
  }

  // The oldest loaded order of each group with more pages; `Infinity` while it has none loaded.
  const limits = ORDER_GROUPS.filter((group) => groupHasMore(data[group])).map((group) => {
    const times = data[group].orders.map((order) => Date.parse(order.createdAt));
    return { group, limit: times.length > 0 ? Math.min(...times) : Infinity };
  });
  const cutoff = limits.length > 0 ? Math.max(...limits.map(({ limit }) => limit)) : -Infinity;

  return {
    orders: [...byId.values()].filter((order) => Date.parse(order.createdAt) > cutoff).sort(compareNewestFirst),
    blocking: limits.filter(({ limit }) => limit === cutoff).map(({ group }) => group),
    hasMore: limits.length > 0,
    totalItems: data.active.totalItems + data.today.totalItems,
  };
}
