import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '../../api/errors';
import type { OrdersService } from '../../api/ordersService';
import { createdToday, restaurantDayStart } from '../../api/restaurantDay';
import type { ListOrdersQuery, Order, OrderStatus } from '../../api/types';
import { type ErrorView, toErrorView } from '../kitchen/kitchenModel';

/** The part of `OrdersService` this list uses: it only reads. */
export type MyOrdersService = Pick<OrdersService, 'listOrders'>;

/**
 * The two lists of "My open orders" (#156): active orders from every date, and orders that became
 * Ready and were created during the current restaurant day. They are separate queries, so the Ready
 * day limit can't hide an older active order.
 */
export const MY_ORDER_LISTS = ['active', 'ready'] as const;
export type MyOrderList = (typeof MY_ORDER_LISTS)[number];

const LIST_STATUSES: Record<MyOrderList, readonly OrderStatus[]> = {
  active: ['PENDING', 'PREPARING'],
  ready: ['READY'],
};

/** Page size of each list request (API maximum 100). Later pages are loaded with Load more. */
export const MY_ORDERS_PAGE_SIZE = 50;
export const MY_ORDERS_POLL_INTERVAL_MS = 20_000;

/** `GET /orders` query of one page of a list: the signed-in user's orders only (`createdBy`). */
export function myOrdersQuery(list: MyOrderList, userId: string, page: number, size: number, now: Date): ListOrdersQuery {
  const query: ListOrdersQuery = { status: LIST_STATUSES[list], createdBy: userId, sort: '-createdAt', page, size };
  return list === 'ready' ? { ...query, from: restaurantDayStart(now) } : query;
}

export interface MyOrderListData {
  orders: Order[];
  /** `page.totalItems` of the list's own request. */
  totalItems: number;
}

export type MyOrdersData = Record<MyOrderList, MyOrderListData>;

export interface MyOpenOrdersState {
  /** The user these lists belong to. */
  userId: string;
  data: MyOrdersData | null;
  loadState: 'loading' | 'loaded' | 'error';
  loadError: ErrorView | null;
  /** A refresh failed while earlier data is still shown. */
  refreshWarning: ErrorView | null;
  lastUpdatedAt: Date | null;
  /** The user asked for a refresh that hasn't answered yet. */
  refreshing: boolean;
  loadingMore: Record<MyOrderList, boolean>;
  /**
   * How many refreshes have ended with the lists shown, and how many have failed. Each grows by
   * one per request group, so a caller can tell whether a refresh it asked for has answered.
   */
  loadedCount: number;
  failedCount: number;
}

export interface UseMyOpenOrdersOptions {
  pollIntervalMs?: number;
  pageSize?: number;
  /** The current time, for the restaurant day of the Ready list. Tests pass a fixed clock. */
  now?: () => Date;
}

type ListPages = Record<MyOrderList, number>;
const FIRST_PAGES: ListPages = { active: 1, ready: 1 };
const NOT_LOADING: Record<MyOrderList, boolean> = { active: false, ready: false };
const systemClock = () => new Date();

function initialState(userId: string): MyOpenOrdersState {
  return {
    userId,
    data: null,
    loadState: 'loading',
    loadError: null,
    refreshWarning: null,
    lastUpdatedAt: null,
    refreshing: false,
    loadingMore: NOT_LOADING,
    loadedCount: 0,
    failedCount: 0,
  };
}

const sameUser = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The signed-in user's open orders, read with the server-side `createdBy` filter. Polls, reloads
 * the wanted pages of both lists from page 1 on every refresh, and keeps the shown orders when a
 * refresh fails. Only the newest request group can change what is shown, and nothing of a
 * previous user is ever returned: the state is tied to `userId`, and orders of another user or
 * status are dropped even if a response contains them.
 */
export function useMyOpenOrders(service: MyOrdersService, userId: string, options: UseMyOpenOrdersOptions = {}) {
  const pollIntervalMs = options.pollIntervalMs ?? MY_ORDERS_POLL_INTERVAL_MS;
  const pageSize = options.pageSize ?? MY_ORDERS_PAGE_SIZE;
  const now = options.now ?? systemClock;

  const [state, setState] = useState<MyOpenOrdersState>(() => initialState(userId));
  /** Every request group gets a number; only the latest one may change the state. */
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Pages per list that each refresh loads (Load more adds one). */
  const pagesWanted = useRef<ListPages>(FIRST_PAGES);
  /** Pages the shown lists were loaded from, and `page.totalPages` in that answer. */
  const loaded = useRef<{ pages: ListPages; totalPages: ListPages }>({ pages: FIRST_PAGES, totalPages: FIRST_PAGES });
  const moreRequested = useRef<Record<MyOrderList, boolean>>(NOT_LOADING);
  const shownData = useRef<MyOrdersData | null>(null);
  /** Totals behind `loadedCount` and `failedCount`; they only grow. */
  const loadedTotal = useRef(0);
  const failedTotal = useRef(0);
  /** The latest `refresh`, for timers and event handlers. */
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);
  /**
   * The latest clock. Kept out of `refresh`'s dependencies, so a caller that passes a new
   * function on each render doesn't restart the refresh; each refresh reads the clock it has then.
   */
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
  });

  const refresh = useCallback(async () => {
    clearTimeout(pollTimer.current);
    // The newest request group wins: an older one is cancelled and its answers are ignored.
    controller.current?.abort();
    const ownController = new AbortController();
    controller.current = ownController;
    generation.current += 1;
    const ownGeneration = generation.current;
    const current = () => ownGeneration === generation.current;
    const pages = pagesWanted.current;
    const at = nowRef.current();

    const loadList = async (list: MyOrderList) => {
      const orders: Order[] = [];
      let totalItems = 0;
      let totalPages = 0;
      let pagesLoaded = 0;
      for (let page = 1; page <= pages[list]; page += 1) {
        const result = await service.listOrders(myOrdersQuery(list, userId, page, pageSize, at), { signal: ownController.signal });
        totalItems = result.page.totalItems;
        totalPages = result.page.totalPages;
        pagesLoaded = page;
        orders.push(...result.items);
        if (page >= result.page.totalPages) break;
      }
      // Only this user's orders of the list's statuses (and, for Ready, of today) are shown; an
      // order can appear twice when the list moved between two pages.
      const seen = new Set<string>();
      const shown = orders.filter(
        (order) =>
          sameUser(order.createdBy.id, userId) &&
          LIST_STATUSES[list].includes(order.status) &&
          (list !== 'ready' || createdToday(order.createdAt, at)) &&
          !seen.has(order.id) &&
          seen.add(order.id),
      );
      return { data: { orders: shown, totalItems }, pagesLoaded: Math.max(1, pagesLoaded), totalPages };
    };

    try {
      const [active, ready] = await Promise.all(MY_ORDER_LISTS.map((list) => loadList(list)));
      if (!current()) return;
      const data: MyOrdersData = { active: active!.data, ready: ready!.data };
      loaded.current = {
        pages: { active: active!.pagesLoaded, ready: ready!.pagesLoaded },
        totalPages: { active: active!.totalPages, ready: ready!.totalPages },
      };
      moreRequested.current = NOT_LOADING;
      shownData.current = data;
      setState({
        userId,
        data,
        loadState: 'loaded',
        loadError: null,
        refreshWarning: null,
        lastUpdatedAt: new Date(),
        refreshing: false,
        loadingMore: NOT_LOADING,
        loadedCount: (loadedTotal.current += 1),
        failedCount: failedTotal.current,
      });
    } catch (error) {
      if (!current() || isAbortError(error)) return;
      ownController.abort();
      // The shown orders and the pages they came from stay; a failed Load more can be tried again.
      pagesWanted.current = loaded.current.pages;
      moreRequested.current = NOT_LOADING;
      const view = toErrorView(error);
      const counts = { loadedCount: loadedTotal.current, failedCount: (failedTotal.current += 1) };
      setState((s) => {
        const base = s.userId === userId ? s : initialState(userId);
        return base.data
          ? { ...base, ...counts, refreshWarning: view, refreshing: false, loadingMore: NOT_LOADING }
          : { ...base, ...counts, loadState: 'error', loadError: view, refreshing: false, loadingMore: NOT_LOADING };
      });
    } finally {
      if (current()) {
        if (controller.current === ownController) controller.current = null;
        pollTimer.current = setTimeout(() => void refreshRef.current(), pollIntervalMs);
      }
    }
  }, [service, userId, pageSize, pollIntervalMs]);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    // A new user (or service) starts from nothing: no pages, no orders of the previous user.
    pagesWanted.current = FIRST_PAGES;
    loaded.current = { pages: FIRST_PAGES, totalPages: FIRST_PAGES };
    moreRequested.current = NOT_LOADING;
    shownData.current = null;
    void refresh();
    return () => {
      generation.current += 1;
      controller.current?.abort();
      controller.current = null;
      clearTimeout(pollTimer.current);
    };
  }, [refresh]);

  /** Refresh asked for by the user. */
  const refreshNow = useCallback(() => {
    setState((s) => (s.userId === userId ? { ...s, refreshing: true } : s));
    void refreshRef.current();
  }, [userId]);

  /** After a failed first load. */
  const retry = useCallback(() => {
    setState((s) => (s.userId === userId && !s.data ? { ...s, loadState: 'loading', loadError: null } : s));
    void refreshRef.current();
  }, [userId]);

  /**
   * Asks, in one request group, for the page after the last one loaded of each given list that
   * still has more; when every reported page of a list is loaded but orders are still missing (one
   * moved between two page requests), that list is reloaded from page 1 instead. Lists without
   * more orders, or already asked for, are skipped. Until the answer is shown, further clicks do
   * nothing.
   */
  const loadMore = useCallback(
    (lists: readonly MyOrderList[]) => {
      const wanted = lists.filter((list) => {
        const shown = shownData.current?.[list];
        return shown !== undefined && shown.orders.length < shown.totalItems && !moreRequested.current[list];
      });
      if (wanted.length === 0) return;
      const { pages, totalPages } = loaded.current;
      for (const list of wanted) {
        moreRequested.current = { ...moreRequested.current, [list]: true };
        if (pages[list] < totalPages[list]) pagesWanted.current = { ...pagesWanted.current, [list]: pages[list] + 1 };
      }
      setState((s) => {
        if (s.userId !== userId) return s;
        const loadingMore = { ...s.loadingMore };
        for (const list of wanted) loadingMore[list] = true;
        return { ...s, loadingMore };
      });
      // One request group for every list asked for, so no request of this click is cancelled.
      void refreshRef.current();
    },
    [userId],
  );

  // Until the first answer for this user, nothing of another user's state is returned.
  const visible = state.userId === userId ? state : initialState(userId);
  return { state: visible, refreshNow, retry, loadMore };
}
