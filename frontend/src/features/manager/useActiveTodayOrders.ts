import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '../../api/errors';
import type { OrdersService } from '../../api/ordersService';
import { type ErrorView, toErrorView } from '../kitchen/kitchenModel';
import { groupHasMore, groupQuery, type GroupData, type GroupsData, mergeGroups, ORDER_GROUPS, type OrderGroup } from './activeTodayOrders';

export type ActiveTodayOrdersService = Pick<OrdersService, 'listOrders'>;

/** Page size of each group request (API maximum 100). */
export const ACTIVE_TODAY_PAGE_SIZE = 50;
export const ACTIVE_TODAY_POLL_INTERVAL_MS = 20_000;
/** Pages one refresh may add while it looks for an order to show; a guard against an inconsistent server. */
const MAX_EXTRA_PAGES = 100;

export interface ActiveTodayOrdersState {
  data: GroupsData | null;
  loadState: 'loading' | 'loaded' | 'error';
  loadError: ErrorView | null;
  /** A refresh failed while earlier data is still shown. */
  refreshWarning: ErrorView | null;
  lastUpdatedAt: Date | null;
  /** The user asked for a refresh that hasn't answered yet. */
  refreshing: boolean;
  loadingMore: boolean;
  /** Refreshes that ended with the list shown, and that failed (they only grow). */
  loadedCount: number;
  failedCount: number;
}

export interface UseActiveTodayOrdersOptions {
  pollIntervalMs?: number;
  pageSize?: number;
  /** Only this user's orders (`createdBy`); left out, the orders of every user. */
  createdBy?: string;
  /** The current time, for the restaurant day of the `today` group. Tests pass a fixed clock. */
  now?: () => Date;
}

type Pages = Record<OrderGroup, number>;
const FIRST_PAGES: Pages = { active: 1, today: 1 };
const INITIAL: ActiveTodayOrdersState = {
  data: null,
  loadState: 'loading',
  loadError: null,
  refreshWarning: null,
  lastUpdatedAt: null,
  refreshing: false,
  loadingMore: false,
  loadedCount: 0,
  failedCount: 0,
};
const systemClock = () => new Date();

/**
 * The manager's "Active & today's orders": both request groups, merged with `mergeGroups`.
 *
 * Every refresh reloads each group from page 1 up to the pages loaded before, so the shown list
 * stays a correct prefix. When nothing can be shown yet, or Load more asked for more, it loads the
 * next page of the groups that limit the list until at least one more order can be shown or no
 * group has more. Polls like My open orders; a failed refresh keeps the shown orders. Only the
 * newest request group can change the state.
 */
export function useActiveTodayOrders(service: ActiveTodayOrdersService, options: UseActiveTodayOrdersOptions = {}) {
  const pollIntervalMs = options.pollIntervalMs ?? ACTIVE_TODAY_POLL_INTERVAL_MS;
  const pageSize = options.pageSize ?? ACTIVE_TODAY_PAGE_SIZE;
  const { createdBy } = options;
  const now = options.now ?? systemClock;

  const [state, setState] = useState<ActiveTodayOrdersState>(INITIAL);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pagesWanted = useRef<Pages>(FIRST_PAGES);
  /** How many orders were shown; Load more wants at least one more. */
  const shownCount = useRef(0);
  const loadedTotal = useRef(0);
  const failedTotal = useRef(0);
  const refreshRef = useRef<(wanted?: number) => Promise<void>>(async () => undefined);
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
  });

  const refresh = useCallback(
    async (wanted = 1) => {
      clearTimeout(pollTimer.current);
      controller.current?.abort();
      const ownController = new AbortController();
      controller.current = ownController;
      generation.current += 1;
      const ownGeneration = generation.current;
      const current = () => ownGeneration === generation.current;
      const at = nowRef.current();

      const loadPage = async (group: OrderGroup, page: number, into: GroupData) => {
        const query = groupQuery(group, page, pageSize, at, createdBy);
        const result = await service.listOrders(query, { signal: ownController.signal });
        // Another user's order is never shown, even if a response contains one.
        const own = createdBy?.toLowerCase();
        into.orders.push(...result.items.filter((order) => own === undefined || order.createdBy.id.toLowerCase() === own));
        into.totalItems = result.page.totalItems;
        into.totalPages = result.page.totalPages;
        into.pagesLoaded = page;
      };
      const loadGroup = async (group: OrderGroup): Promise<GroupData> => {
        const data: GroupData = { orders: [], totalItems: 0, totalPages: 0, pagesLoaded: 0 };
        for (let page = 1; page <= pagesWanted.current[group]; page += 1) {
          await loadPage(group, page, data);
          if (page >= data.totalPages) break;
        }
        return data;
      };

      try {
        const [active, today] = await Promise.all(ORDER_GROUPS.map((group) => loadGroup(group)));
        const data: GroupsData = { active: active!, today: today! };
        let merged = mergeGroups(data);
        for (let extra = 0; extra < MAX_EXTRA_PAGES && merged.orders.length < wanted && merged.blocking.length > 0; extra += 1) {
          await Promise.all(
            merged.blocking.filter((group) => groupHasMore(data[group])).map((group) => loadPage(group, data[group].pagesLoaded + 1, data[group])),
          );
          merged = mergeGroups(data);
        }
        if (!current()) return;
        pagesWanted.current = { active: Math.max(1, data.active.pagesLoaded), today: Math.max(1, data.today.pagesLoaded) };
        shownCount.current = merged.orders.length;
        setState({
          data,
          loadState: 'loaded',
          loadError: null,
          refreshWarning: null,
          lastUpdatedAt: new Date(),
          refreshing: false,
          loadingMore: false,
          loadedCount: (loadedTotal.current += 1),
          failedCount: failedTotal.current,
        });
      } catch (error) {
        if (!current() || isAbortError(error)) return;
        ownController.abort();
        const view = toErrorView(error);
        const counts = { loadedCount: loadedTotal.current, failedCount: (failedTotal.current += 1) };
        setState((s) =>
          s.data
            ? { ...s, ...counts, refreshWarning: view, refreshing: false, loadingMore: false }
            : { ...s, ...counts, loadState: 'error', loadError: view, refreshing: false, loadingMore: false },
        );
      } finally {
        if (current()) {
          if (controller.current === ownController) controller.current = null;
          pollTimer.current = setTimeout(() => void refreshRef.current(), pollIntervalMs);
        }
      }
    },
    [service, pageSize, pollIntervalMs, createdBy],
  );

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    pagesWanted.current = FIRST_PAGES;
    shownCount.current = 0;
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
    setState((s) => ({ ...s, refreshing: true }));
    void refreshRef.current();
  }, []);

  /** After a failed first load. */
  const retry = useCallback(() => {
    setState((s) => (s.data ? s : { ...s, loadState: 'loading', loadError: null }));
    void refreshRef.current();
  }, []);

  /** Loads pages until at least one more order can be shown. */
  const loadMore = useCallback(() => {
    setState((s) => ({ ...s, loadingMore: true }));
    void refreshRef.current(shownCount.current + 1);
  }, []);

  return { state, refreshNow, retry, loadMore };
}
