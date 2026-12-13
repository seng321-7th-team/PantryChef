import { useMemo } from 'react';
import type { AuditLogService } from '../../api/auditLogService';
import type { OrdersMode } from '../../api/createOrdersService';
import type { OrdersService } from '../../api/ordersService';
import { todaysSampleOrders } from '../../api/mock/sampleOrders';
import { sampleAuditLog } from '../../api/mock/sampleScreens';
import { SampleDataPage } from '../../components/SampleDataPage';
import { StateMessage } from '../../components/StateMessage';
import { OrdersTable } from '../orders/OrdersTable';
import { ActiveTodayOrdersPanel } from './ActiveTodayOrdersPanel';
import { AuditLogPanel } from './AuditLogPanel';

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

/** The order list: `GET /orders` and cancel with `PATCH /orders/{orderId}/status`. */
export interface ManagerOrdersDeps {
  service: Pick<OrdersService, 'listOrders' | 'updateOrderStatus'>;
  /** From `canLateCancel(user)`. */
  canLateCancel: boolean;
}

interface OrdersAuditPageProps {
  mode: OrdersMode;
  /** "Active & today's orders" from the orders service (the API in http mode, the in-memory mock in mock mode). */
  orders?: ManagerOrdersDeps;
  /** http mode: the audit log (`GET /audit-logs`). Without it http mode says the screen isn't connected. */
  auditLog?: AuditLogService;
}

/**
 * scr-05a-orders-and-audit. The "Preview as" switch of the prototype is not part of this screen.
 * With `orders`, the list is "Active & today's orders" (#135, decision of 11 Dec) with Cancel and
 * Late cancel, in both modes. http mode reads the audit log from the API; mock mode shows the sample
 * audit log. Without `orders`, mock mode shows the static sample orders with disabled actions.
 */
export function OrdersAuditPage({ mode, auditLog, orders }: OrdersAuditPageProps) {
  if (mode === 'http' && auditLog) return <OrdersAuditHttpPage auditLog={auditLog} orders={orders ?? null} />;
  return <OrdersAuditSamplePage mode={mode} orders={orders ?? null} />;
}

function OrdersAuditHttpPage({ auditLog, orders }: { auditLog: AuditLogService; orders: ManagerOrdersDeps | null }) {
  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">Orders &amp; audit log</h1>
        </div>
      </div>
      <div className="split split--orders">
        {orders ? (
          <ActiveTodayOrdersPanel service={orders.service} canLateCancel={orders.canLateCancel} />
        ) : (
          <section className="panel panel--flush split__main" aria-labelledby="todays-orders">
            <h2 id="todays-orders" className="panel__title panel__title--padded">
              Active &amp; today&apos;s orders
            </h2>
            <StateMessage tone="neutral" title="This list is not connected to the API yet." />
          </section>
        )}
        <AuditLogPanel service={auditLog} />
      </div>
    </main>
  );
}

function OrdersAuditSamplePage({ mode, orders: live }: { mode: OrdersMode; orders: ManagerOrdersDeps | null }) {
  const orders = useMemo(() => todaysSampleOrders(), []);
  const audit = useMemo(() => sampleAuditLog(), []);

  return (
    <SampleDataPage
      title="Orders & audit log"
      mode={mode}
      notImplemented={
        live
          ? 'The orders and Cancel use the in-memory mock orders; the audit log is static sample data.'
          : 'Cancel and Late cancel are not connected in this build.'
      }
    >
      <div className="split split--orders">
        {live ? (
          <ActiveTodayOrdersPanel service={live.service} canLateCancel={live.canLateCancel} />
        ) : (
          <section className="panel panel--flush split__main" aria-labelledby="todays-orders">
            <h2 id="todays-orders" className="panel__title panel__title--padded">
              Today&apos;s orders
            </h2>
            <OrdersTable orders={orders} viewer="manager" showRecipeVersions />
          </section>
        )}

        <section className="panel panel--flush split__side" aria-labelledby="audit-log">
          <h2 id="audit-log" className="panel__title panel__title--padded">
            Audit log
          </h2>
          <ul className="audit-list">
            {audit.map(({ entry, subject, summary, actorRole }) => (
              <li key={entry.id} className="audit-list__row">
                <p className="audit-list__meta">
                  <span>
                    {time.format(new Date(entry.occurredAt))} · {actorRole} · {entry.actor.username}
                  </span>
                  <span>{subject}</span>
                </p>
                <p className="audit-list__action">{entry.action}</p>
                <p className="audit-list__summary">{summary}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SampleDataPage>
  );
}
