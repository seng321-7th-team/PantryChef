import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiProblemError, isAbortError, isUncertainOutcome } from '../../api/errors';
import type { OrdersService } from '../../api/ordersService';
import { randomUuid } from '../../api/randomUuid';

/** The part of `OrdersService` the kitchen board uses. */
export type KitchenOrdersService = Pick<OrdersService, 'listOrders' | 'updateOrderStatus'>;
import type { KitchenTargetStatus, Order } from '../../api/types';
import {
  actionFor,
  BOARD_STATUSES,
  type BoardData,
  type BoardStatus,
  columnQuery,
  columnText,
  DEFAULT_POLL_INTERVAL_MS,
  type ErrorView,
  findLoadedStatus,
  isBoardStatus,
  moveOrder,
  PAGE_SIZE,
  toErrorView,
} from './kitchenModel';

export interface CardAction {
  target: KitchenTargetStatus;
  from: BoardStatus;
  /** Idempotency-Key of this logical status change. */
  key: string;
  /** running: request in flight; uncertain: result unknown, retry reuses the key; failed: rejected. */
  phase: 'running' | 'uncertain' | 'failed';
  error?: ErrorView;
}

export interface BoardNotice {
  title: string;
  detail: string;
  code?: string;
}

export interface KitchenBoardState {
  data: BoardData | null;
  loadState: 'loading' | 'loaded' | 'error';
  loadError: ErrorView | null;
  /** A refresh failed while earlier data is still shown. */
  refreshWarning: ErrorView | null;
  lastUpdatedAt: Date | null;
  actions: Record<string, CardAction>;
  notice: BoardNotice | null;
  /**
   * Result of the last status change that the server confirmed with the requested status, for
   * example "Order #1042 moved to Preparing." Only the user's own action sets it; refreshes do not.
   */
  moveMessage: string | null;
  /** Columns whose next page was requested with Load more and isn't shown yet. */
  loadingMore: Record<BoardStatus, boolean>;
}

export interface UseKitchenBoardOptions {
  pollIntervalMs?: number;
  createIdempotencyKey?: () => string;
  /** The current time, for the restaurant day of the Ready column. Tests pass a fixed clock. */
  now?: () => Date;
}

type ColumnPages = Record<BoardStatus, number>;

const FIRST_PAGES: ColumnPages = { PENDING: 1, PREPARING: 1, READY: 1 };
const NOT_LOADING: Record<BoardStatus, boolean> = { PENDING: false, PREPARING: false, READY: false };

const randomKey = () => randomUuid();
const systemClock = () => new Date();

const initialState: KitchenBoardState = {
  data: null,
  loadState: 'loading',
  loadError: null,
  refreshWarning: null,
  lastUpdatedAt: null,
  actions: {},
  notice: null,
  moveMessage: null,
  loadingMore: NOT_LOADING,
};

/** Drops unresolved card actions that a fresh server view shows as completed or moved on. */
function reconcileActions(actions: Record<string, CardAction>, board: BoardData): Record<string, CardAction> {
  const next: Record<string, CardAction> = {};
  for (const [orderId, action] of Object.entries(actions)) {
    if (action.phase === 'running') {
      next[orderId] = action;
      continue;
    }
    const status = findLoadedStatus(board, orderId);
    if (status === undefined || status === action.from) next[orderId] = action;
  }
  return next;
}

/**
 * Pages of each column that the shown board was built from, and the column's `page.totalPages`
 * in that answer. Kept apart from the cards: a status change removes cards and overlapping pages
 * are merged, so the number of cards doesn't tell which page comes next.
 */
interface LoadedPages {
  pages: ColumnPages;
  totalPages: ColumnPages;
}

const NOTHING_LOADED: LoadedPages = { pages: FIRST_PAGES, totalPages: FIRST_PAGES };

function conflictNotice(order: Order, target: KitchenTargetStatus, error: ApiProblemError): BoardNotice {
  const code = error.code ?? 'INVALID_STATUS_TRANSITION';
  if (target === 'PREPARING') {
    return { title: `Order #${order.orderNumber} was already started`, detail: 'The board has been refreshed.', code };
  }
  return {
    title: `Order #${order.orderNumber} could not be marked as ready`,
    detail: 'Its status was changed elsewhere. The board has been refreshed.',
    code,
  };
}

export function useKitchenBoard(service: KitchenOrdersService, options: UseKitchenBoardOptions = {}) {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const createKey = options.createIdempotencyKey ?? randomKey;
  const now = options.now ?? systemClock;

  const [state, setState] = useState<KitchenBoardState>(initialState);
  // The latest state, for event handlers such as Load more.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const mounted = useRef(false);
  const mutationEpoch = useRef(0);
  const refreshInFlight = useRef(false);
  const refreshAgain = useRef(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const listController = useRef<AbortController | null>(null);
  const mutationControllers = useRef(new Set<AbortController>());
  const actionsRef = useRef<Record<string, CardAction>>({});
  const refreshRef = useRef<() => void>(() => undefined);
  /** Pages per column that each refresh loads, from page 1 (Load more adds one). */
  const pagesWanted = useRef<ColumnPages>(FIRST_PAGES);
  /** What the shown board was loaded from; updated only when a refresh is shown. */
  const loaded = useRef<LoadedPages>(NOTHING_LOADED);
  /** Columns with a Load more that no shown refresh has answered yet; blocks repeated clicks. */
  const moreRequested = useRef<Record<BoardStatus, boolean>>(NOT_LOADING);

  const updateActions = useCallback((change: (current: Record<string, CardAction>) => Record<string, CardAction>) => {
    actionsRef.current = change(actionsRef.current);
    const actions = actionsRef.current;
    setState((s) => ({ ...s, actions }));
  }, []);

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) {
      // At most one refresh group at a time; remember the request instead of dropping it.
      refreshAgain.current = true;
      return;
    }
    clearTimeout(pollTimer.current);
    refreshInFlight.current = true;
    refreshAgain.current = false;
    const controller = new AbortController();
    listController.current = controller;
    const startedAtEpoch = mutationEpoch.current;
    const pages = pagesWanted.current;
    const at = now();

    // One column: its pages from 1 up to the pages wanted, one after another. Every refresh starts
    // again at page 1, so an order that changed status between two page requests isn't skipped
    // for long (paging is by offset).
    const loadColumn = async (status: BoardStatus) => {
      const orders: Order[] = [];
      let totalItems = 0;
      let totalPages = 0;
      let pagesLoaded = 0;
      for (let page = 1; page <= pages[status]; page += 1) {
        const result = await service.listOrders(columnQuery(status, page, at), { signal: controller.signal });
        totalItems = result.page.totalItems;
        totalPages = result.page.totalPages;
        pagesLoaded = page;
        orders.push(...result.items);
        if (page >= result.page.totalPages) break;
      }
      // An order can appear twice when the list moved between two pages; only this column's
      // status belongs here (CANCELLED orders are never active kitchen tasks).
      const seen = new Set<string>();
      const shown = orders.filter((order) => order.status === status && !seen.has(order.id) && seen.add(order.id));
      return { column: { orders: shown, totalItems }, pagesLoaded, totalPages };
    };

    // A status change succeeded, or Load more asked for another page, while this group was in
    // flight: its answers belong to an older query.
    const outdated = () => startedAtEpoch !== mutationEpoch.current || pages !== pagesWanted.current;

    try {
      // Separate requests per column; together they are not one atomic server snapshot.
      const columns = await Promise.all(BOARD_STATUSES.map((status) => loadColumn(status)));
      if (!mounted.current || controller.signal.aborted) return;
      if (outdated()) {
        // Discarded; a new group is requested.
        refreshAgain.current = true;
        return;
      }
      const data = Object.fromEntries(BOARD_STATUSES.map((status, i) => [status, columns[i]!.column])) as BoardData;
      const fromColumns = (pick: (i: number) => number) =>
        Object.fromEntries(BOARD_STATUSES.map((status, i) => [status, pick(i)])) as ColumnPages;
      loaded.current = {
        pages: fromColumns((i) => Math.max(1, columns[i]!.pagesLoaded)),
        totalPages: fromColumns((i) => columns[i]!.totalPages),
      };
      moreRequested.current = NOT_LOADING;
      actionsRef.current = reconcileActions(actionsRef.current, data);
      const actions = actionsRef.current;
      setState((s) => ({
        ...s,
        data,
        actions,
        loadState: 'loaded',
        loadError: null,
        refreshWarning: null,
        lastUpdatedAt: new Date(),
        loadingMore: NOT_LOADING,
      }));
    } catch (error) {
      controller.abort();
      if (isAbortError(error) || !mounted.current) return;
      if (outdated()) {
        // A newer query (a status change or Load more) is waiting; it runs next and decides what is
        // shown. Its pages and Load more state are kept.
        refreshAgain.current = true;
        return;
      }
      const view = toErrorView(error);
      // The cards and the page range they were loaded from stay; a failed Load more can be tried
      // again, and the next refresh loads the same pages.
      pagesWanted.current = loaded.current.pages;
      moreRequested.current = NOT_LOADING;
      setState((s) =>
        s.data
          ? { ...s, refreshWarning: view, loadingMore: NOT_LOADING }
          : { ...s, loadState: 'error', loadError: view, loadingMore: NOT_LOADING },
      );
    } finally {
      if (listController.current === controller) listController.current = null;
      refreshInFlight.current = false;
      if (mounted.current) {
        if (refreshAgain.current) {
          refreshAgain.current = false;
          refreshRef.current();
        } else {
          pollTimer.current = setTimeout(() => refreshRef.current(), pollIntervalMs);
        }
      }
    }
  }, [service, pollIntervalMs, now]);

  useEffect(() => {
    refreshRef.current = () => void refresh();
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    const controllers = mutationControllers.current;
    void refresh();
    return () => {
      mounted.current = false;
      clearTimeout(pollTimer.current);
      listController.current?.abort();
      for (const controller of controllers) controller.abort();
      controllers.clear();
    };
  }, [refresh]);

  const runAction = useCallback(
    async (order: Order) => {
      if (!isBoardStatus(order.status)) return;
      const from = order.status;
      const definition = actionFor[from];
      if (!definition) return;
      const existing = actionsRef.current[order.id];
      if (existing?.phase === 'running') return;

      // A retry after an unknown result is the same logical operation: same key, same body.
      const key =
        existing?.phase === 'uncertain' && existing.target === definition.target && existing.from === from
          ? existing.key
          : createKey();
      const target = definition.target;
      updateActions((a) => ({ ...a, [order.id]: { target, from, key, phase: 'running' } }));
      setState((s) => (s.moveMessage ? { ...s, moveMessage: null } : s));

      const controller = new AbortController();
      mutationControllers.current.add(controller);
      try {
        const updated = await service.updateOrderStatus(order.id, { status: target }, key, {
          signal: controller.signal,
        });
        if (!mounted.current) return;
        mutationEpoch.current += 1;
        updateActions((a) => {
          const rest = { ...a };
          delete rest[order.id];
          return rest;
        });
        // moveOrder works on the current board, so a refresh that already showed this change is
        // not counted twice. The refresh below reconciles cases a first page cannot decide.
        // The message names only the confirmed status; a 2xx answer with another status is not
        // reported as the requested move.
        const moveMessage =
          updated.status === target ? `Order #${order.orderNumber} moved to ${columnText[target].title}.` : null;
        // Only the pages shown; a Load more still in flight adds nothing yet.
        const limit = (status: BoardStatus) => loaded.current.pages[status] * PAGE_SIZE;
        // The Ready day is the one current when the answer is applied, as in the refresh below.
        const appliedAt = now();
        setState((s) => ({ ...s, ...(s.data ? { data: moveOrder(s.data, updated, from, appliedAt, limit) } : {}), moveMessage }));
        refreshRef.current();
      } catch (error) {
        if (isAbortError(error) || !mounted.current) return;
        if (error instanceof ApiProblemError && error.code === 'INVALID_STATUS_TRANSITION') {
          updateActions((a) => {
            const rest = { ...a };
            delete rest[order.id];
            return rest;
          });
          setState((s) => ({ ...s, notice: conflictNotice(order, target, error) }));
          refreshRef.current();
          return;
        }
        const phase = isUncertainOutcome(error) ? 'uncertain' : 'failed';
        updateActions((a) => ({ ...a, [order.id]: { target, from, key, phase, error: toErrorView(error) } }));
        if (phase === 'uncertain') refreshRef.current();
      } finally {
        mutationControllers.current.delete(controller);
      }
    },
    [service, createKey, updateActions, now],
  );

  const retryLoad = useCallback(() => {
    setState((s) => (s.data ? s : { ...s, loadState: 'loading', loadError: null }));
    refreshRef.current();
  }, []);

  const dismissNotice = useCallback(() => setState((s) => ({ ...s, notice: null })), []);

  /**
   * Asks for the page after the last one loaded. Cards removed by a status change or duplicates
   * dropped between pages don't change which page comes next. When every page the server reported
   * is loaded but cards are still missing (an order moved between two page requests), the column
   * is reloaded from page 1 instead, never past `totalPages`. The refresh loads every column from
   * page 1; until it is shown, further clicks do nothing.
   */
  const loadMore = useCallback((status: BoardStatus) => {
    const column = stateRef.current.data?.[status];
    if (!column || column.orders.length >= column.totalItems || moreRequested.current[status]) return;
    moreRequested.current = { ...moreRequested.current, [status]: true };
    const { pages, totalPages } = loaded.current;
    if (pages[status] < totalPages[status]) {
      pagesWanted.current = { ...pagesWanted.current, [status]: pages[status] + 1 };
    }
    setState((s) => ({ ...s, loadingMore: { ...s.loadingMore, [status]: true } }));
    refreshRef.current();
  }, []);

  return { state, runAction, retryLoad, dismissNotice, loadMore };
}
