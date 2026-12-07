import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import type { OrdersMode } from '../../api/createOrdersService';
import { todaysSampleOrders } from '../../api/mock/sampleOrders';
import { SAMPLE_DRAFT, SAMPLE_MY_OPEN_ORDER_NUMBERS, sampleMenuItems } from '../../api/mock/sampleScreens';
import type { MenuItem, OrderCreate } from '../../api/types';
import { SampleDataPage } from '../../components/SampleDataPage';
import { OrderStatusBadge } from '../../components/StatusBadge';
import { buildOrderBody, tableLabelProblem, type OutcomeView } from './orderSubmission';
import { type OrderSubmissionStore, type SubmissionSnapshot, useOrderSubmission } from './orderSubmissionStore';

/** Portions at or below this number are shown as a warning, as in scr-02a (Köfte Plate). */
const FEW_PORTIONS = 5;

function portionsText(item: MenuItem): { text: string; tone: 'normal' | 'warning' | 'out' } {
  if (item.availablePortions === 0) return { text: 'Out of stock', tone: 'out' };
  const text = `${item.availablePortions} portion${item.availablePortions === 1 ? '' : 's'} available`;
  return { text, tone: item.availablePortions <= FEW_PORTIONS ? 'warning' : 'normal' };
}

type Draft = Map<string, number>;

function draftFromBody(menu: MenuItem[], body: OrderCreate): Draft {
  const known = new Set(menu.map((item) => item.id));
  return new Map(body.items.filter((line) => known.has(line.menuItemId)).map((line) => [line.menuItemId, line.quantity]));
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
 */
function openingDraft(menu: MenuItem[], snapshot: SubmissionSnapshot, mode: OrdersMode): { draft: Draft; table: string } {
  const state = snapshot.state;
  const body = state.phase !== 'editing' ? state.attempt.body : state.result?.body;
  if (body) {
    const sent = state.phase === 'editing' && state.result?.kind === 'sent';
    return { draft: sent ? new Map() : draftFromBody(menu, body), table: body.tableLabel ?? '' };
  }
  return { draft: sampleDraft(menu), table: mode === 'mock' ? SAMPLE_DRAFT.tableLabel : '' };
}

/** Short state for the order bar, which stays visible when the panel is closed on narrow screens. */
function barStatus(snapshot: SubmissionSnapshot): string | null {
  const state = snapshot.state;
  if (state.phase === 'sending') return 'Sending…';
  if (state.phase === 'uncertain') return 'Not confirmed';
  if (state.result?.kind === 'sent') return `Sent as #${state.result.order.orderNumber}`;
  if (state.result?.kind === 'rejected') return 'Not sent';
  return null;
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
}

/**
 * scr-02a to scr-02c. Send to kitchen goes through `submissions` (#156).
 *
 * The menu and "My open orders" have no API source yet: GET /menu-items is not connected in the
 * frontend, and "My open orders" needs the signed-in user's id for `createdBy` (#133). So the
 * screen runs only in mock mode, on the sample menu; http mode says it is not connected instead of
 * showing sample data as live data.
 */
export function NewOrderPage({ mode, submissions }: NewOrderPageProps) {
  // The only menu source in this build is the sample data, which mock mode alone may show.
  const menu = useMemo(() => (mode === 'mock' ? sampleMenuItems() : []), [mode]);
  const openOrders = useMemo(
    () => todaysSampleOrders().filter((order) => SAMPLE_MY_OPEN_ORDER_NUMBERS.includes(order.orderNumber)),
    [],
  );
  const snapshot = useOrderSubmission(submissions);
  const { state } = snapshot;
  const [opening] = useState(() => openingDraft(menu, submissions.getSnapshot(), mode));
  const [draft, setDraft] = useState<Draft>(opening.draft);
  const [tableLabel, setTableLabel] = useState(opening.table);
  const locked = state.phase !== 'editing';
  // While locked, the screen shows exactly what was sent.
  const lockedBody = state.phase !== 'editing' ? state.attempt.body : null;
  const shownDraft = lockedBody ? draftFromBody(menu, lockedBody) : draft;
  const shownTable = lockedBody ? (lockedBody.tableLabel ?? '') : tableLabel;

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

  // Reacts once to each new answer, while rendering (React's pattern for state that follows a
  // changed input). An answer that arrived while the screen was closed is already part of
  // `opening`, so it is not handled again.
  const [seenSettled, setSeenSettled] = useState(snapshot.settledCount);
  if (snapshot.settledCount !== seenSettled) {
    setSeenSettled(snapshot.settledCount);
    if (state.phase === 'editing' && state.result) {
      const { result } = state;
      setDraft(result.kind === 'sent' ? new Map() : draftFromBody(menu, result.body));
      setTableLabel(result.body.tableLabel ?? '');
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

  const draftLines = menu.filter((item) => shownDraft.has(item.id));
  const dishCount = [...shownDraft.values()].reduce((sum, quantity) => sum + quantity, 0);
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
    if (draftLines.length === 0 || tableProblem !== null) return;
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
      setDraft(draftFromBody(menu, lockedBody));
      setTableLabel(lockedBody.tableLabel ?? '');
    }
    submissions.startNewAttempt();
  }

  return (
    <SampleDataPage
      title="New order"
      mode={mode}
      notImplemented="Send to kitchen goes to the in-memory mock service. My open orders and Cancel are not connected in this build."
      httpDetail="The menu with available portions (GET /menu-items) and your open orders are not loaded from the API yet, so orders can't be taken here. Use mock mode to see this screen with sample data."
    >
      <div className="split split--waiter">
        <div className="split__main">
          <p className="section-hint">Portions available now</p>
          <ul className="menu-grid" aria-label="Menu">
            {menu.map((item) => {
              const portions = portionsText(item);
              const inOrder = shownDraft.get(item.id);
              return (
                <li key={item.id} className="panel menu-card">
                  <h2 className="menu-card__name">{item.name}</h2>
                  <p className={`menu-card__portions menu-card__portions--${portions.tone}`}>{portions.text}</p>
                  <div className="menu-card__footer">
                    <span className="menu-card__in-order">{inOrder ? `${inOrder} in order` : ''}</span>
                    {item.availablePortions === 0 ? (
                      <button type="button" className="btn btn--disabled" disabled>
                        Unavailable
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--outline"
                        onClick={() => change(item, 1)}
                        disabled={locked || inOrder === item.availablePortions}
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

          <section className="panel" aria-labelledby="my-open-orders">
            <h2 id="my-open-orders" className="panel__title">
              My open orders
            </h2>
            <ul className="row-list">
              {openOrders.map((order) => (
                <li key={order.id} className="row-list__row">
                  <strong>#{order.orderNumber}</strong>
                  <span className="muted">Table {order.tableLabel}</span>
                  <span className="row-list__grow">
                    {order.items.map((line) => `${line.quantity}× ${line.menuItemName}`).join(', ')}
                  </span>
                  <OrderStatusBadge status={order.status} />
                  <span className="row-list__action">
                    {order.status === 'PENDING' ? (
                      <button type="button" className="btn btn--outline-muted" disabled title="Not connected in this build">
                        Cancel
                      </button>
                    ) : (
                      <span className="muted small">Ask a manager to cancel</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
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

            {draftLines.length === 0 ? (
              <p className="muted">Add dishes from the menu.</p>
            ) : (
              <ul className="draft-list">
                {draftLines.map((item) => (
                  <li key={item.id} className="draft-list__row">
                    <span className="draft-list__name">{item.name}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => change(item, -1)}
                      disabled={locked}
                      aria-label={`Remove one ${item.name}`}
                    >
                      −
                    </button>
                    <strong className="draft-list__qty">{shownDraft.get(item.id)}</strong>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => change(item, 1)}
                      disabled={locked || shownDraft.get(item.id) === item.availablePortions}
                      aria-label={`Add one ${item.name}`}
                    >
                      +
                    </button>
                  </li>
                ))}
              </ul>
            )}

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
                disabled={state.phase === 'sending' || draftLines.length === 0 || tableProblem !== null}
                aria-busy={state.phase === 'sending'}
              >
                {state.phase === 'sending' ? 'Sending…' : 'Send to kitchen'}
              </button>
            ) : null}
            <p className="small muted">The order is sent only if every dish can be made.</p>
          </div>
        </aside>
      </div>
    </SampleDataPage>
  );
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
