import { useMemo } from 'react';
import type { OrdersMode } from '../../api/createOrdersService';
import type { OrdersService } from '../../api/ordersService';
import { todaysSampleOrders } from '../../api/mock/sampleOrders';
import { SampleDataPage } from '../../components/SampleDataPage';
import { ActiveTodayOrdersPanel } from '../manager/ActiveTodayOrdersPanel';
import { OrdersTable } from '../orders/OrdersTable';

interface WaiterOrdersPageProps {
  mode: OrdersMode;
  /** http mode: the signed-in waiter's orders and their cancellation. The mock demo has no user. */
  own?: { service: Pick<OrdersService, 'listOrders' | 'updateOrderStatus'>; userId: string; canLateCancel: boolean } | null;
}

/**
 * The waiter's Orders screen (scr-05c). In http mode it lists the signed-in waiter's own orders:
 * Pending and Preparing from every date, and Ready and Cancelled created today (#256). Mock mode
 * shows the sample table, without the 403 banner: the banner is the answer to a late-cancel
 * request, not the default view.
 */
export function WaiterOrdersPage({ mode, own = null }: WaiterOrdersPageProps) {
  const orders = useMemo(() => todaysSampleOrders(), []);
  if (mode === 'http' && own) {
    return (
      <main className="page page--waiter">
        <div className="page__title-row">
          <h1 className="page__title">Orders</h1>
        </div>
        {/* The key starts the list again for another user. */}
        <ActiveTodayOrdersPanel
          key={own.userId}
          service={own.service}
          canLateCancel={own.canLateCancel}
          viewer="waiter"
          options={{ createdBy: own.userId }}
        />
      </main>
    );
  }
  return (
    <SampleDataPage
      title="Orders"
      mode={mode}
      notImplemented="Cancel and Late cancel are not connected in this build."
    >
      <section className="panel panel--flush" aria-labelledby="todays-orders">
        <div className="panel__title-row panel__title-row--padded">
          <h2 id="todays-orders" className="panel__title">
            Today&apos;s orders
          </h2>
          <span className="small muted">Late cancel: only a manager or authorized waiter</span>
        </div>
        <OrdersTable orders={orders} viewer="waiter" />
      </section>
    </SampleDataPage>
  );
}
