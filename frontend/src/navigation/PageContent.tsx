import type { AuditLogService } from '../api/auditLogService';
import type { OrdersMode } from '../api/createOrdersService';
import type { IngredientsService } from '../api/ingredientsService';
import type { InventoryService } from '../api/inventoryService';
import type { OrdersService } from '../api/ordersService';
import type { RecipesService } from '../api/recipesService';
import type { Ingredient } from '../api/types';
import { KitchenBoardPage } from '../features/kitchen/KitchenBoardPage';
import { InventoryPage } from '../features/manager/InventoryPage';
import { InventoryStockPage } from '../features/manager/InventoryStockPage';
import { OrdersAuditPage } from '../features/manager/OrdersAuditPage';
import { RecipesHttpPage } from '../features/manager/RecipesHttpPage';
import { RecipesPage } from '../features/manager/RecipesPage';
import { StaffPermissionsPage } from '../features/manager/StaffPermissionsPage';
import { NewOrderPage } from '../features/waiter/NewOrderPage';
import { createOrderSubmissionStore, type OrderSubmissionStore } from '../features/waiter/orderSubmissionStore';
import { WaiterOrdersPage } from '../features/waiter/WaiterOrdersPage';
import type { PageId } from './routes';

/** What the Inventory screen needs for New ingredient. */
export interface IngredientsDeps {
  /** `null` when no ingredients service exists for the mode. */
  service: IngredientsService | null;
  /** Ingredients `service` created in this app session (kept by the shell, like the service). */
  created: readonly Ingredient[];
  onCreated: (ingredient: Ingredient) => void;
}

const NO_INGREDIENTS: IngredientsDeps = { service: null, created: [], onCreated: () => undefined };

/**
 * For New order without a submission store, which is http mode: the screen only says it isn't
 * connected there (no menu, no Send to kitchen), so nothing reaches this store.
 */
const NOT_CONNECTED_SUBMISSIONS: OrderSubmissionStore = createOrderSubmissionStore(
  { createOrder: () => Promise.reject(new Error('Send to kitchen is not connected in http mode')) },
  { unloadTarget: null },
);

interface PageContentProps {
  page: PageId;
  service: OrdersService;
  mode: OrdersMode;
  ingredients?: IngredientsDeps;
  /** Send to kitchen (#156); the demo passes its mock store. */
  submissions?: OrderSubmissionStore;
  /** http mode: stock levels and history for Inventory (`GET /inventory`, `GET /inventory/movements`). */
  inventory?: InventoryService;
  /** http mode: current recipes and versions for Recipes (`GET /recipes`, read only). */
  recipes?: RecipesService;
  /** http mode: the audit log of Orders & audit (`GET /audit-logs`). */
  auditLog?: AuditLogService;
}

/** The screen of one route. Used by the demo role preview (mock mode) and the signed-in app (http mode). */
export function PageContent({
  page,
  service,
  mode,
  ingredients = NO_INGREDIENTS,
  submissions = NOT_CONNECTED_SUBMISSIONS,
  inventory,
  recipes,
  auditLog,
}: PageContentProps) {
  switch (page) {
    case 'waiter-new-order':
      return <NewOrderPage mode={mode} submissions={submissions} />;
    case 'waiter-orders':
      return <WaiterOrdersPage mode={mode} />;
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
      // Mock mode keeps the sample screen; http mode reads the recipes when the shell passes the service,
      // and Edit recipe uses the inventory service for the active ingredients a line may use.
      if (mode === 'http' && recipes) return <RecipesHttpPage service={recipes} {...(inventory ? { inventory } : {})} />;
      return <RecipesPage mode={mode} />;
    case 'manager-orders':
      return <OrdersAuditPage mode={mode} {...(auditLog ? { auditLog } : {})} />;
    case 'manager-staff':
      return <StaffPermissionsPage mode={mode} />;
  }
}
