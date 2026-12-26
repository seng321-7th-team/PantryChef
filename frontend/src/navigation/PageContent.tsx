import type { AuditLogService } from '../api/auditLogService';
import type { OrdersMode } from '../api/createOrdersService';
import type { IngredientsService } from '../api/ingredientsService';
import type { InventoryService } from '../api/inventoryService';
import type { MenuService } from '../api/menuService';
import type { OrdersService } from '../api/ordersService';
import type { RecipesService } from '../api/recipesService';
import type { Ingredient } from '../api/types';
import { KitchenBoardPage } from '../features/kitchen/KitchenBoardPage';
import { InventoryPage } from '../features/manager/InventoryPage';
import { InventoryStockPage } from '../features/manager/InventoryStockPage';
import { NewMenuItemPage } from '../features/manager/NewMenuItemPage';
import { OrdersAuditPage } from '../features/manager/OrdersAuditPage';
import { RecipesHttpPage } from '../features/manager/RecipesHttpPage';
import { RecipesPage } from '../features/manager/RecipesPage';
import { StaffPage } from '../features/manager/StaffPage';
import { StaffPermissionsPage } from '../features/manager/StaffPermissionsPage';
import type { UsersService } from '../api/usersService';
import { NewOrderPage } from '../features/waiter/NewOrderPage';
import { createOrderSubmissionStore, type OrderSubmissionStore } from '../features/waiter/orderSubmissionStore';
import type { CancelSupport } from '../features/waiter/MyOpenOrdersPanel';
import type { MyOrdersService } from '../features/waiter/useMyOpenOrders';
import { WaiterOrdersPage } from '../features/waiter/WaiterOrdersPage';
import type { PageId, SubPage } from './routes';

/** What the Inventory screen needs for New ingredient. */
export interface IngredientsDeps {
  /** `null` when no ingredients service exists for the mode. */
  service: IngredientsService | null;
  /** Ingredients `service` created in this app session (kept by the shell, like the service). */
  created: readonly Ingredient[];
  onCreated: (ingredient: Ingredient) => void;
}

const NO_INGREDIENTS: IngredientsDeps = { service: null, created: [], onCreated: () => undefined };

/** What New order needs (#156): the menu (`GET /menu-items`), Send to kitchen and My open orders. */
export interface NewOrderDeps {
  menu: MenuService;
  /** Created with an OrdersService that has `createOrder`; lives as long as the shell. */
  submissions: OrderSubmissionStore;
  /** http mode: `GET /orders` with `createdBy` for the signed-in user. The mock demo has no user. */
  myOrders?: { service: MyOrdersService; userId: string; cancel?: CancelSupport };
}

/**
 * For New order without its services: the screen only says it isn't connected (no menu, no Send
 * to kitchen), so nothing reaches this store.
 */
const NOT_CONNECTED_SUBMISSIONS: OrderSubmissionStore = createOrderSubmissionStore(
  { createOrder: () => Promise.reject(new Error('Send to kitchen is not connected')) },
  { unloadTarget: null, storage: null },
);

interface PageContentProps {
  page: PageId;
  service: OrdersService;
  mode: OrdersMode;
  ingredients?: IngredientsDeps;
  /** Menu and Send to kitchen for New order; the demo passes its mock services, http mode the session's. */
  newOrder?: NewOrderDeps;
  /** http mode: stock levels and history for Inventory (`GET /inventory`, `GET /inventory/movements`). */
  inventory?: InventoryService;
  /** http mode: current recipes and versions for Recipes (`GET /recipes`, read only). */
  recipes?: RecipesService;
  /**
   * http mode: menu items for Recipes (`GET /menu-items`, all of them, for price and status) and, when
   * the service has them, New menu item, Edit details, Archive and Restore.
   */
  menu?: MenuService;
  /** A screen of its own inside the page's menu entry (see `SUB_PAGES`). */
  view?: SubPage['view'];
  /** http mode: the audit log of Orders & audit (`GET /audit-logs`). */
  auditLog?: AuditLogService;
  /** http mode: the staff accounts of Staff permissions, and who is signed in (`GET /users`). */
  staff?: { service: UsersService; currentUserId: string };
  /** `canLateCancel(user)` of the signed-in user, or of the demo role in mock mode. */
  canLateCancel?: boolean;
}

/** The screen of one route. Used by the demo role preview (mock mode) and the signed-in app (http mode). */
export function PageContent({
  page,
  service,
  mode,
  ingredients = NO_INGREDIENTS,
  newOrder,
  inventory,
  recipes,
  menu,
  view,
  auditLog,
  staff,
  canLateCancel = false,
}: PageContentProps) {
  switch (page) {
    case 'waiter-new-order':
      return (
        <NewOrderPage
          mode={mode}
          submissions={newOrder?.submissions ?? NOT_CONNECTED_SUBMISSIONS}
          menuService={newOrder?.menu ?? null}
          myOrders={newOrder?.myOrders ?? null}
        />
      );
    case 'waiter-orders':
      return (
        <WaiterOrdersPage
          mode={mode}
          own={newOrder?.myOrders ? { service, userId: newOrder.myOrders.userId, canLateCancel } : null}
        />
      );
    case 'chef-kitchen':
      return <KitchenBoardPage service={service} />;
    case 'manager-inventory':
      // Mock mode keeps the sample screen; http mode reads the stock levels when the shell passes the service,
      // and offers New ingredient when it also passes an ingredients service.
      if (mode === 'http' && inventory) return <InventoryStockPage service={inventory} ingredients={ingredients.service} />;
      return (
        <InventoryPage
          mode={mode}
          ingredientsService={ingredients.service}
          createdIngredients={ingredients.created}
          onIngredientCreated={ingredients.onCreated}
        />
      );
    case 'manager-recipes':
      // Mock mode keeps the sample screen (also at the New menu item path); http mode reads the recipes
      // when the shell passes the service. Edit recipe and New menu item use the inventory service for
      // the active ingredients a line may use; the menu service adds the menu item writes.
      if (mode === 'http' && recipes) {
        if (view === 'new-menu-item') return <NewMenuItemPage recipes={recipes} menu={menu ?? null} inventory={inventory ?? null} />;
        return <RecipesHttpPage service={recipes} {...(inventory ? { inventory } : {})} {...(menu ? { menu } : {})} />;
      }
      return <RecipesPage mode={mode} />;
    case 'manager-orders':
      return <OrdersAuditPage mode={mode} orders={{ service, canLateCancel }} {...(auditLog ? { auditLog } : {})} />;
    case 'manager-staff':
      // Mock mode keeps the sample screen; http mode manages the accounts of the API.
      if (mode === 'http' && staff) return <StaffPage service={staff.service} currentUserId={staff.currentUserId} />;
      return <StaffPermissionsPage mode={mode} />;
  }
}
