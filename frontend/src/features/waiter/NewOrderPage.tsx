import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import type { OrdersMode } from '../../api/createOrdersService';
import { loadWaiterMenu, MenuChangedError, type MenuService } from '../../api/menuService';
import { todaysSampleOrders } from '../../api/mock/sampleOrders';
import { SAMPLE_DRAFT, SAMPLE_MY_OPEN_ORDER_NUMBERS } from '../../api/mock/sampleScreens';
import type { MenuItem, OrderCreate } from '../../api/types';
import { Banner } from '../../components/Banner';
import { SampleDataPage } from '../../components/SampleDataPage';
import { StateMessage } from '../../components/StateMessage';
import { href } from '../../navigation/routes';
import { describeLoadError, type LoadErrorView } from '../manager/loadErrors';
import { useLoadedPage } from '../manager/useLoadedPage';
import { MyOpenOrdersPanel, MyOrderRow } from './MyOpenOrdersPanel';
import { buildOrderBody, tableLabelProblem, type OutcomeView } from './orderSubmission';
import { type OrderSubmissionStore, type SubmissionResult, type SubmissionSnapshot, useOrderSubmission } from './orderSubmissionStore';
import type { CancelSupport } from './MyOpenOrdersPanel';
import type { MyOrdersService } from './useMyOpenOrders';

/** Portions at or below this number are shown as a warning, as in scr-02a (Köfte Plate). */
const FEW_PORTIONS = 5;

function portionsText(item: MenuItem): { text: string; tone: 'normal' | 'warning' | 'out' } {
  if (item.availablePortions === 0) return { text: 'Out of stock', tone: 'out' };
  const text = `${item.availablePortions} portion${item.availablePortions === 1 ? '' : 's'} available`;
  return { text, tone: item.availablePortions <= FEW_PORTIONS ? 'warning' : 'normal' };
}

/**
 * Whether one more portion of `item` may be added when `quantity` is already in the order. The
 * menu card and the + button use it, so both stay disabled when a reloaded menu offers fewer
 * portions than the draft already holds.
 */
function canAddMore(quantity: number | undefined, item: MenuItem): boolean {
  return (quantity ?? 0) < item.availablePortions;
}

/** "1 dish is …" / "2 dishes are …": dishes of an editable draft that the loaded menu no longer has. */
function droppedDishesText(count: number): string {
  return count === 1
    ? "1 dish is no longer on the menu and won't be sent."
    : `${count} dishes are no longer on the menu and won't be sent.`;
}

type Draft = Map<string, number>;

/**
 * Every line of a body, also of dishes that are not on the menu now. An editable draft shows and
 * sends only the dishes of the current menu (see `editableLines` and `buildOrderBody`).
 */
function draftFromBody(body: OrderCreate): Draft {
  return new Map(body.items.map((line) => [line.menuItemId, line.quantity]));
}

/** One line of the current order. `item` is undefined when the dish isn't on the loaded menu. */
interface OrderLine {
  id: string;
  name: string;
  quantity: number;
  item: MenuItem | undefined;
}

/**
 * Name of a sent dish that isn't on the loaded menu: the body holds only its id. With a loaded menu
 * the dish has left it; otherwise the menu is still loading or failed to load.
 */
function unknownDishName(menu: 'loaded' | 'loading' | 'failed'): string {
  if (menu === 'loaded') return 'No longer on the menu';
  return menu === 'loading' ? 'Loading the dish name…' : 'Dish name unavailable';
}

/** The failed menu load as text; a menu that kept changing while it loaded is worth another try. */
function menuLoadError(error: unknown): LoadErrorView {
  if (error instanceof MenuChangedError) {
    return { title: "The menu couldn't be loaded.", detail: error.message, retry: true };
  }
  return describeLoadError(error, 'the menu');
}

function sampleDraft(menu: MenuItem[]): Draft {
  const byName = new Map(menu.map((item) => [item.name, item.id]));
  return new Map(
    SAMPLE_DRAFT.lines.flatMap(([name, quantity]) => {
      const id = byName.get(name);
      return id === undefined ? [] : [[id, quantity] as [string, number]];
    }),
  );
}

/**
 * The draft to show when the screen opens. If a send is running, unclear or has an answer, the
 * draft comes from the body that was sent (empty after a confirmed order), not from the sample.
 * Otherwise mock mode starts with the sample draft once its menu has loaded (`useSample`), and
 * http mode starts empty.
 */
function openingDraft(snapshot: SubmissionSnapshot, mode: OrdersMode): { draft: Draft; table: string; useSample: boolean } {
  const state = snapshot.state;
  const body = state.phase !== 'editing' ? state.attempt.body : state.result?.body;
  if (body) {
    // An order exists for these: its dishes are not offered again.
    const sent = state.phase === 'editing' && (state.result?.kind === 'sent' || state.result?.kind === 'exists');
    return { draft: sent ? new Map() : draftFromBody(body), table: body.tableLabel ?? '', useSample: false };
  }
  return { draft: new Map(), table: mode === 'mock' ? SAMPLE_DRAFT.tableLabel : '', useSample: mode === 'mock' };
}

/** Short state for the order bar, which stays visible when the panel is closed on narrow screens. */
function barStatus(snapshot: SubmissionSnapshot): string | null {
  const state = snapshot.state;
  if (state.phase === 'sending') return 'Sending…';
  if (state.phase === 'uncertain') return 'Not confirmed';
  if (state.result?.kind === 'sent') return `Sent as #${state.result.order.orderNumber}`;
  if (state.result?.kind === 'rejected') return 'Not sent';
  if (state.result?.kind === 'exists') return 'Already sent';
  return null;
}

/**
 * Whether an answer changes the portions the menu offers, so the menu is read again: a created
 * order (also the replay of an earlier one, or one that already exists for the key) took stock, and a definite stock answer shows that the
 * portions shown were out of date. An unclear result and other rejections don't say anything new.
 */
function changesPortions(result: SubmissionResult): boolean {
  if (result.kind !== 'rejected') return true;
  return result.view.code === 'INSUFFICIENT_STOCK' || result.view.code === 'MENU_ITEM_UNAVAILABLE';
}

/** Local clock time for the end of the retry window, for example "14:32". */
function clockTime(time: number): string {
  return new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

type FocusTarget = 'retry' | 'back' | 'result';

interface NewOrderPageProps {
  mode: OrdersMode;
  /** Sends orders and keeps an attempt while the screen is closed. Created with the app's OrdersService. */
  submissions: OrderSubmissionStore;
  /** `GET /menu-items` (#178), read with `loadWaiterMenu`. `null`: no menu source, so the screen isn't connected. */
  menuService: MenuService | null;
  /**
   * http mode: "My open orders" from `GET /orders` with `createdBy` (#156), for the signed-in user.
   * Left out, http mode says the list isn't loaded; mock mode shows the Figma sample rows.
   */
  myOrders?: { service: MyOrdersService; userId: string; cancel?: CancelSupport } | null;
}

/**
 * scr-02a to scr-02c. The menu comes from `menuService` (the mock menu in mock mode, `GET /menu-items`
 * in http mode), and Send to kitchen goes through `submissions` (#156). "My open orders" is sample
 * data in mock mode and the signed-in user's orders from `GET /orders` in http mode (`myOrders`).
 */
export function NewOrderPage({ mode, submissions, menuService, myOrders = null }: NewOrderPageProps) {
  if (menuService === null) {
    return (
      <SampleDataPage
        title="New order"
        mode="http"
        notImplemented=""
        httpDetail="The menu with available portions (GET /menu-items) isn't loaded in this build, so orders can't be taken here."
      >
        {null}
      </SampleDataPage>
    );
  }
  return <NewOrderScreen mode={mode} submissions={submissions} menuService={menuService} myOrders={myOrders} />;
}

function NewOrderScreen({ mode, submissions, menuService, myOrders = null }: NewOrderPageProps & { menuService: MenuService }) {
  const loadMenu = useCallback((signal: AbortSignal) => loadWaiterMenu(menuService, { signal }), [menuService]);
  const menuLoad = useLoadedPage(loadMenu);
  const menu = useMemo(() => menuLoad.data ?? [], [menuLoad.data]);
  const menuLoaded = menuLoad.data !== null;
  const menuError = menuLoad.error === null ? null : menuLoadError(menuLoad.error);
  const openOrders = useMemo(
    () =>
      mode === 'mock' ? todaysSampleOrders().filter((order) => SAMPLE_MY_OPEN_ORDER_NUMBERS.includes(order.orderNumber)) : [],
    [mode],
  );
  const snapshot = useOrderSubmission(submissions);
  const { state } = snapshot;
  const [opening] = useState(() => openingDraft(submissions.getSnapshot(), mode));
  const [draft, setDraft] = useState<Draft>(opening.draft);
  const [tableLabel, setTableLabel] = useState(opening.table);
  // Mock mode's sample draft needs the menu's ids, so it is set once the first menu has loaded.
  const [sampleApplied, setSampleApplied] = useState(!opening.useSample);
  if (!sampleApplied && menuLoad.data !== null) {
    setSampleApplied(true);
    setDraft(sampleDraft(menuLoad.data));
  }
  const locked = state.phase !== 'editing';
  // While locked, the screen shows exactly what was sent: every line of the body, also a dish that
  // has left the menu since.
  const lockedBody = state.phase !== 'editing' ? state.attempt.body : null;
  const shownTable = lockedBody ? (lockedBody.tableLabel ?? '') : tableLabel;
  const byId = useMemo(() => new Map(menu.map((item) => [item.id, item])), [menu]);
  const lines: OrderLine[] = lockedBody
    ? lockedBody.items.map((line) => {
        const item = byId.get(line.menuItemId);
        const name = item?.name ?? unknownDishName(menuLoaded ? 'loaded' : menuError !== null ? 'failed' : 'loading');
        return { id: line.menuItemId, name, quantity: line.quantity, item };
      })
    : menu
        .filter((item) => draft.has(item.id))
        .map((item) => ({ id: item.id, name: item.name, quantity: draft.get(item.id)!, item }));
  const inOrder = (id: string) => lines.find((line) => line.id === id)?.quantity;
  // An editable draft can still hold dishes of an earlier body (an unclear or rejected send) that
  // have left the menu since. They aren't listed or sent (`buildOrderBody`), so the waiter is told.
  const droppedDishes = !locked && menuLoaded ? [...draft.keys()].filter((id) => !byId.has(id)).length : 0;

  // On narrow screens the current order is a bar at the bottom that opens into a panel. It opens
  // by itself when there is something to see about a send.
  const [summaryOpen, setSummaryOpen] = useState(() => barStatus(submissions.getSnapshot()) !== null);
  const summaryToggleRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  // Each request gets a new object, so the effect below runs once per request.
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget } | null>(null);
  const tableId = useId();
  const tableHintId = useId();

  // Grows when an answer means there is an order "My open orders" may not show yet.
  const [ordersSignal, setOrdersSignal] = useState(0);

  // Reacts once to each new answer, while rendering (React's pattern for state that follows a
  // changed input). An answer that arrived while the screen was closed is already part of
  // `opening`, so it is not handled again.
  const [seenSettled, setSeenSettled] = useState(snapshot.settledCount);
  if (snapshot.settledCount !== seenSettled) {
    setSeenSettled(snapshot.settledCount);
    if (state.phase === 'editing' && state.result) {
      const { result } = state;
      setDraft(result.kind === 'rejected' ? draftFromBody(result.body) : new Map());
      setTableLabel(result.body.tableLabel ?? '');
      // The cart and the notices stay as they are; only the portions are read again. A failed read
      // keeps the shown menu and says so (see the menu warning).
      if (changesPortions(result)) menuLoad.retry();
      if (result.kind !== 'rejected') setOrdersSignal((signal) => signal + 1);
    }
    setSummaryOpen(true);
    setFocusRequest({ target: state.phase === 'uncertain' ? 'retry' : 'result' });
  }

  // When the retry window ends, Retry is replaced; focus follows to the button that takes its place.
  const retryExpired = state.phase === 'uncertain' && state.retryExpired;
  const [seenExpired, setSeenExpired] = useState(retryExpired);
  if (retryExpired !== seenExpired) {
    setSeenExpired(retryExpired);
    if (retryExpired) setFocusRequest({ target: 'retry' });
  }

  // Moves focus after the render that shows the target, unless the user has moved on elsewhere.
  useEffect(() => {
    if (focusRequest === null) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body && !asideRef.current?.contains(active)) return;
    const { target } = focusRequest;
    const element = target === 'retry' ? retryRef.current : target === 'back' ? backRef.current : resultRef.current;
    element?.focus();
  }, [focusRequest]);

  function change(item: MenuItem, delta: number) {
    if (locked) return;
    submissions.clearResult();
    setDraft((current) => {
      const next = new Map(current);
      const quantity = Math.min((next.get(item.id) ?? 0) + delta, item.availablePortions);
      if (quantity <= 0) next.delete(item.id);
      else next.set(item.id, quantity);
      return next;
    });
  }

  const dishCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const tableProblem = tableLabelProblem(tableLabel);
  const tableText = shownTable.trim() === '' ? 'No table' : `Table ${shownTable.trim()}`;
  const status = barStatus(snapshot);

  function onSummaryKeyDown(event: KeyboardEvent) {
    if (summaryOpen && event.key === 'Escape') {
      setSummaryOpen(false);
      summaryToggleRef.current?.focus();
    }
  }

  function onSend() {
    if (lines.length === 0 || tableProblem !== null) return;
    // Only dishes of the current menu are sent; a dish that has left it is dropped from the draft.
    submissions.send(buildOrderBody(menu, draft, tableLabel));
  }

  function askNewAttempt() {
    setFocusRequest({ target: 'back' });
    submissions.askNewAttempt();
  }

  function cancelNewAttempt() {
    setFocusRequest({ target: 'retry' });
    submissions.cancelNewAttempt();
  }

  function startNewAttempt() {
    // The unclear attempt's draft becomes editable; nothing is sent.
    if (lockedBody) {
      setDraft(draftFromBody(lockedBody));
      setTableLabel(lockedBody.tableLabel ?? '');
    }
    submissions.startNewAttempt();
  }

  let menuBody: ReactNode;
  if (!menuLoaded && menuError !== null) {
    menuBody = (
      <StateMessage
        tone="error"
        title={menuError.title}
        detail={menuError.detail}
        code={menuError.code}
        action={
          menuError.retry ? (
            <button type="button" className="btn btn--primary" onClick={menuLoad.retry}>
              Retry
            </button>
          ) : undefined
        }
      />
    );
  } else if (!menuLoaded) {
    menuBody = <StateMessage tone="neutral" title="Loading the menu…" />;
  } else if (menu.length === 0) {
    menuBody = <p className="muted">No dishes on the menu right now.</p>;
  } else {
    menuBody = (
      <ul className="menu-grid" aria-label="Menu">
        {menu.map((item) => {
          const portions = portionsText(item);
          const inOrderCount = inOrder(item.id);
          return (
            <li key={item.id} className="panel menu-card">
              <h2 className="menu-card__name">{item.name}</h2>
              <p className={`menu-card__portions menu-card__portions--${portions.tone}`}>{portions.text}</p>
              <div className="menu-card__footer">
                <span className="menu-card__in-order">{inOrderCount ? `${inOrderCount} in order` : ''}</span>
                {item.availablePortions === 0 ? (
                  <button type="button" className="btn btn--disabled" disabled>
                    Unavailable
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn--outline"
                    onClick={() => change(item, 1)}
                    disabled={locked || !canAddMore(inOrderCount, item)}
                    aria-label={`Add ${item.name}`}
                  >
                    Add
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <main className="page page--waiter">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">New order</h1>
        </div>
      </div>
      {/* In http mode with cancel support, My open orders cancels orders itself, so there is nothing to note. */}
      {mode === 'mock' || !myOrders?.cancel ? (
        <p className="preview-note" role="note">
          {mode === 'mock'
            ? 'Sample data (Figma, 20 Nov 2026). Send to kitchen goes to the in-memory mock service. Cancel is not connected in this build.'
            : 'Cancel is not connected in this build.'}
        </p>
      ) : null}
      <div className="split split--waiter">
        <div className="split__main">
          <p className="section-hint">Portions available now</p>
          <section aria-label="Menu dishes" aria-busy={menuLoad.loading}>
            {/* A failed read after an order keeps the last menu; the order's own result stays as it is. */}
            {menuLoaded && menuError !== null ? (
              <Banner
                role="status"
                title="Couldn't refresh the menu."
                detail={`${menuError.detail} The portions shown may be out of date.`}
                code={menuError.code}
              >
                {menuError.retry ? (
                  <button type="button" className="btn btn--outline-muted" onClick={menuLoad.retry}>
                    Refresh
                  </button>
                ) : null}
              </Banner>
            ) : null}
            {menuBody}
          </section>

          {mode === 'http' && myOrders ? (
            <MyOpenOrdersPanel
              service={myOrders.service}
              userId={myOrders.userId}
              refreshSignal={ordersSignal}
              // A cancellation releases reserved stock, so the portions offered can change.
              cancel={myOrders.cancel ? { ...myOrders.cancel, onOrdersChanged: menuLoad.retry } : null}
            />
          ) : (
            <section className="panel" aria-labelledby="my-open-orders">
              <h2 id="my-open-orders" className="panel__title">
                My open orders
              </h2>
              {mode === 'http' ? (
                <p className="muted">Your open orders aren&apos;t loaded from the API yet.</p>
              ) : (
                <ul className="row-list" aria-label="My open orders">
                  {openOrders.map((order) => (
                    <MyOrderRow key={order.id} order={order} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <aside
          ref={asideRef}
          className="panel split__side order-summary"
          aria-labelledby="current-order"
          data-open={summaryOpen}
          onKeyDown={onSummaryKeyDown}
        >
          <div className="panel__title-row order-summary__head">
            <h2 id="current-order" className="panel__title panel__title--large">
              Current order
            </h2>
            <span className="muted order-summary__table">
              {tableText}
              {status !== null ? (
                <>
                  {' · '}
                  <strong className="order-summary__state">{status}</strong>
                </>
              ) : null}
            </span>
            {/* Shown on narrow screens only (app.css); on wider screens the order is always open. */}
            <button
              ref={summaryToggleRef}
              type="button"
              className="order-summary__toggle"
              aria-expanded={summaryOpen}
              aria-controls="order-summary-body"
              onClick={() => setSummaryOpen((open) => !open)}
            >
              {summaryOpen ? 'Hide order' : 'Show order'} ({dishCount} {dishCount === 1 ? 'dish' : 'dishes'})
            </button>
          </div>
          <div id="order-summary-body" className="order-summary__body">
            <div className="table-field">
              <label htmlFor={tableId} className="table-field__label">
                Table <span className="muted small">(optional)</span>
              </label>
              <input
                id={tableId}
                className="table-field__input"
                value={shownTable}
                onChange={(event) => {
                  submissions.clearResult();
                  setTableLabel(event.target.value);
                }}
                readOnly={locked}
                autoComplete="off"
                aria-invalid={tableProblem !== null}
                aria-describedby={tableProblem !== null ? tableHintId : undefined}
              />
              {tableProblem !== null && !locked ? (
                <p id={tableHintId} className="table-field__error">
                  {tableProblem}
                </p>
              ) : null}
            </div>

            {lines.length === 0 ? (
              <p className="muted">Add dishes from the menu.</p>
            ) : (
              <ul className="draft-list">
                {lines.map((line) => (
                  <li key={line.id} className="draft-list__row">
                    <span className="draft-list__name">{line.name}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => line.item && change(line.item, -1)}
                      disabled={locked || !line.item}
                      aria-label={`Remove one ${line.name}`}
                    >
                      −
                    </button>
                    <strong className="draft-list__qty">{line.quantity}</strong>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => line.item && change(line.item, 1)}
                      disabled={locked || !line.item || !canAddMore(line.quantity, line.item)}
                      aria-label={`Add one ${line.name}`}
                    >
                      +
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {droppedDishes > 0 ? (
              <p className="muted small" role="note">
                {droppedDishesText(droppedDishes)}
              </p>
            ) : null}

            {state.phase === 'editing' && state.result?.kind === 'sent' ? (
              <div ref={resultRef} tabIndex={-1} className="send-result send-result--sent" role="status">
                <strong>Order #{state.result.order.orderNumber} sent to the kitchen</strong>
                <span>It stays Pending until the chef starts preparing it.</span>
                {state.result.afterUnresolved ? (
                  <span>An earlier send wasn&apos;t confirmed. Check the kitchen board for a second order.</span>
                ) : null}
              </div>
            ) : null}
            {state.phase === 'editing' && state.result?.kind === 'rejected' ? (
              <OutcomeMessage view={state.result.view} messageRef={resultRef} />
            ) : null}
            {state.phase === 'editing' && state.result?.kind === 'exists' ? (
              <OutcomeMessage view={state.result.view} messageRef={resultRef}>
                <OrdersLink />
              </OutcomeMessage>
            ) : null}

            {state.phase === 'uncertain' ? (
              <OutcomeMessage view={state.view}>
                {state.confirmingNewAttempt ? (
                  <div className="send-result__confirm" role="group" aria-label="Start a new order">
                    <p>
                      <strong>This may create a duplicate order.</strong> If the first order reached the kitchen, sending
                      again as a new order makes two. Retry sends the first order again instead.
                    </p>
                    <div className="send-result__actions">
                      <button ref={backRef} type="button" className="btn btn--outline" onClick={cancelNewAttempt}>
                        Back
                      </button>
                      <button type="button" className="btn btn--outline-muted" onClick={startNewAttempt}>
                        Start a new order
                      </button>
                    </div>
                  </div>
                ) : state.retryExpired ? (
                  <>
                    <p>
                      <strong>It&apos;s too late to send this order again.</strong> More than 10 minutes have passed
                      since it was first sent. It may still have reached the kitchen: check your open orders before you
                      take it again.
                    </p>
                    <OrdersLink />
                    <div className="send-result__actions">
                      <button ref={retryRef} type="button" className="btn btn--outline-muted" onClick={askNewAttempt}>
                        Start a new order…
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span>You can retry until {clockTime(state.retryUntil)}.</span>
                    <div className="send-result__actions">
                      <button ref={retryRef} type="button" className="btn btn--primary" onClick={submissions.retry}>
                        Retry
                      </button>
                      <button type="button" className="btn btn--outline-muted" onClick={askNewAttempt}>
                        Start a new order…
                      </button>
                    </div>
                  </>
                )}
              </OutcomeMessage>
            ) : null}

            {state.phase === 'editing' && snapshot.unresolvedEarlier ? (
              <p className="send-result__warning" role="note">
                An earlier send of an order wasn&apos;t confirmed. Sending now creates a separate order.
              </p>
            ) : null}

            {state.phase !== 'uncertain' ? (
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={onSend}
                disabled={state.phase === 'sending' || lines.length === 0 || tableProblem !== null}
                aria-busy={state.phase === 'sending'}
              >
                {state.phase === 'sending' ? 'Sending…' : 'Send to kitchen'}
              </button>
            ) : null}
            <p className="small muted">The order is sent only if every dish can be made.</p>
          </div>
        </aside>
      </div>
    </main>
  );
}

/** To the waiter's Orders screen, where an order that may or does exist can be looked up. */
function OrdersLink() {
  return <a href={href('/waiter/orders')}>Open Orders</a>;
}

function OutcomeMessage({
  view,
  messageRef,
  children,
}: {
  view: OutcomeView;
  messageRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  return (
    <div ref={messageRef} tabIndex={messageRef ? -1 : undefined} className="send-result send-result--problem" role="alert">
      <strong>{view.title}</strong>
      <span>{view.detail}</span>
      {view.lines.length > 0 ? (
        <ul className="send-result__lines">
          {view.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {view.code ? <span className="send-result__code">Code: {view.code}</span> : null}
      {children}
    </div>
  );
}
