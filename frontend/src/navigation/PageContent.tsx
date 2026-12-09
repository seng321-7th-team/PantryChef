import type { OrdersMode } from '../api/createOrdersService';
import type { OrdersService } from '../api/ordersService';
import { KitchenBoardPage } from '../features/kitchen/KitchenBoardPage';
import { InventoryPage } from '../features/manager/InventoryPage';
import { OrdersAuditPage } from '../features/manager/OrdersAuditPage';
import { RecipesPage } from '../features/manager/RecipesPage';
import { StaffPermissionsPage } from '../features/manager/StaffPermissionsPage';
import { NewOrderPage } from '../features/waiter/NewOrderPage';
import { WaiterOrdersPage } from '../features/waiter/WaiterOrdersPage';
import type { PageId } from './routes';

interface PageContentProps {
  page: PageId;
  service: OrdersService;
  mode: OrdersMode;
  /** http mode: the signed-in user's id (`GET /auth/me`). The mock demo has no signed-in user. */
  userId?: string;
}

/** The screen of one route. Used by the demo role preview (mock mode) and the signed-in app (http mode). */
export function PageContent({ page, service, mode, userId }: PageContentProps) {
  switch (page) {
    case 'waiter-new-order':
      return <NewOrderPage mode={mode} {...(mode === 'http' && userId ? { myOrders: { service, userId } } : {})} />;
    case 'waiter-orders':
      return <WaiterOrdersPage mode={mode} />;
    case 'chef-kitchen':
      return <KitchenBoardPage service={service} />;
    case 'manager-inventory':
      return <InventoryPage mode={mode} />;
    case 'manager-recipes':
      return <RecipesPage mode={mode} />;
    case 'manager-orders':
      return <OrdersAuditPage mode={mode} />;
    case 'manager-staff':
      return <StaffPermissionsPage mode={mode} />;
  }
}
