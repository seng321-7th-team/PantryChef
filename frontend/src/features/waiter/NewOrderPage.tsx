import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { OrdersMode } from '../../api/createOrdersService';
import { todaysSampleOrders } from '../../api/mock/sampleOrders';
import { SAMPLE_DRAFT, SAMPLE_MY_OPEN_ORDER_NUMBERS, sampleMenuItems } from '../../api/mock/sampleScreens';
import type { MenuItem } from '../../api/types';
import { SampleDataPage } from '../../components/SampleDataPage';
import { StateMessage } from '../../components/StateMessage';
import { MyOpenOrdersPanel, MyOrderRow } from './MyOpenOrdersPanel';
import type { MyOrdersService } from './useMyOpenOrders';

/** Portions at or below this number are shown as a warning, as in scr-02a (Köfte Plate). */
const FEW_PORTIONS = 5;

function portionsText(item: MenuItem): { text: string; tone: 'normal' | 'warning' | 'out' } {
  if (item.availablePortions === 0) return { text: 'Out of stock', tone: 'out' };
  const text = `${item.availablePortions} portion${item.availablePortions === 1 ? '' : 's'} available`;
  return { text, tone: item.availablePortions <= FEW_PORTIONS ? 'warning' : 'normal' };
}

interface NewOrderPageProps {
  mode: OrdersMode;
  /**
   * http mode: the orders service and the signed-in user's id for "My open orders". Mock mode
   * keeps the Figma sample rows and doesn't use it.
   */
  myOrders?: { service: MyOrdersService; userId: string };
}

/**
 * scr-02a-waiter-default. The draft can be edited on the page; sending is not connected. In http
 * mode only "My open orders" is loaded from the API; the menu and the draft aren't shown.
 */
export function NewOrderPage({ mode, myOrders }: NewOrderPageProps) {
  const menu = useMemo(() => sampleMenuItems(), []);
  const openOrders = useMemo(
    () => todaysSampleOrders().filter((order) => SAMPLE_MY_OPEN_ORDER_NUMBERS.includes(order.orderNumber)),
    [],
  );
  const [draft, setDraft] = useState<Map<string, number>>(() => {
    const byName = new Map(menu.map((item) => [item.name, item.id]));
    return new Map(SAMPLE_DRAFT.lines.map(([name, quantity]) => [byName.get(name)!, quantity]));
  });

  function change(item: MenuItem, delta: number) {
    setDraft((current) => {
      const next = new Map(current);
      const quantity = Math.min((next.get(item.id) ?? 0) + delta, item.availablePortions);
      if (quantity <= 0) next.delete(item.id);
      else next.set(item.id, quantity);
      return next;
    });
  }

  const draftLines = menu.filter((item) => draft.has(item.id));
  const dishCount = [...draft.values()].reduce((sum, quantity) => sum + quantity, 0);

  // On narrow screens the current order is a bar at the bottom that opens into a panel.
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryToggleRef = useRef<HTMLButtonElement>(null);

  function onSummaryKeyDown(event: KeyboardEvent) {
    if (summaryOpen && event.key === 'Escape') {
      setSummaryOpen(false);
      summaryToggleRef.current?.focus();
    }
  }

  return (
    <SampleDataPage
      title="New order"
      mode={mode}
      notImplemented="The order is kept on this page only: Send to kitchen and Cancel are not connected in this build."
      httpDetail="Taking orders isn't connected yet: the menu with available portions and Send to kitchen need API requests that this build doesn't make. Your open orders below are read from the API."
      httpContent={
        myOrders ? (
          <MyOpenOrdersPanel service={myOrders.service} userId={myOrders.userId} />
        ) : (
          <StateMessage tone="error" title="Your open orders can't be loaded." detail="The signed-in user is not known." />
        )
      }
    >
      <div className="split split--waiter">
        <div className="split__main">
          <p className="section-hint">Portions available now</p>
          <ul className="menu-grid" aria-label="Menu">
            {menu.map((item) => {
              const portions = portionsText(item);
              const inOrder = draft.get(item.id);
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
                        disabled={inOrder === item.availablePortions}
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
                <MyOrderRow key={order.id} order={order} />
              ))}
            </ul>
          </section>
        </div>

        <aside
          className="panel split__side order-summary"
          aria-labelledby="current-order"
          data-open={summaryOpen}
          onKeyDown={onSummaryKeyDown}
        >
          <div className="panel__title-row order-summary__head">
            <h2 id="current-order" className="panel__title panel__title--large">
              Current order
            </h2>
            <span className="muted order-summary__table">Table {SAMPLE_DRAFT.tableLabel}</span>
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
            {draftLines.length === 0 ? (
              <p className="muted">No dishes added.</p>
            ) : (
              <ul className="draft-list">
                {draftLines.map((item) => (
                  <li key={item.id} className="draft-list__row">
                    <span className="draft-list__name">{item.name}</span>
                    <button type="button" className="qty-btn" onClick={() => change(item, -1)} aria-label={`Remove one ${item.name}`}>
                      −
                    </button>
                    <strong className="draft-list__qty">{draft.get(item.id)}</strong>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => change(item, 1)}
                      disabled={draft.get(item.id) === item.availablePortions}
                      aria-label={`Add one ${item.name}`}
                    >
                      +
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn btn--primary btn--block" disabled>
              Send to kitchen
            </button>
            <p className="small muted">
              Sending is not connected in this build. In the application, the order is sent only if every dish can
              be made (otherwise 409 INSUFFICIENT_STOCK and nothing is reserved).
            </p>
          </div>
        </aside>
      </div>
    </SampleDataPage>
  );
}
