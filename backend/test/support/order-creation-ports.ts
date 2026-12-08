/*
 * Source of SqlMenuItemsForOrder: CatalogService.lockMenuItemsForOrder in
 * backend/src/catalog/catalog.service.ts of #175 (feature/140-menu-items) at
 * 265ea51c586dcc7a91883cd0c23cbdef4058b3d6 (unchanged since 6a6e678). Same query: FOR SHARE,
 * ascending id, unknown ids left out of the map.
 *
 * Test code only (S3-16 decision K10). Production binds MENU_ITEMS_FOR_ORDER to CatalogService
 * once #175 is merged, and INGREDIENTS_FOR_ORDER to IngredientsService once CatalogModule
 * provides it; see backend/src/orders/order-creation.module.ts.
 */
import { Global, Injectable, Module } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { AuditModule } from '../../src/audit/audit.module';
import { AuditService } from '../../src/audit/audit.service';
import { INGREDIENT_AUDIT } from '../../src/catalog/ingredients/ingredient-audit';
import { IngredientsService } from '../../src/catalog/ingredients/ingredients.service';
import { STOCK_RECORDS } from '../../src/catalog/ingredients/stock-records';
import { DatabaseModule } from '../../src/database/database.module';
import type { Database } from '../../src/database/database.types';
import { InventoryModule } from '../../src/inventory/inventory.module';
import { InventoryService } from '../../src/inventory/inventory.service';
import {
  INGREDIENTS_FOR_ORDER,
  MENU_ITEMS_FOR_ORDER,
  type LockedMenuItem,
  type MenuItemsForOrder,
} from '../../src/orders/order-ports';

/** `MenuItemsForOrder` with the query of #175 (see the top of this file). */
@Injectable()
export class SqlMenuItemsForOrder implements MenuItemsForOrder {
  async lockMenuItemsForOrder(tx: Transaction<Database>, menuItemIds: readonly string[]): Promise<Map<string, LockedMenuItem>> {
    const ids = [...new Set(menuItemIds.map((id) => id.toLowerCase()))].sort();
    if (ids.length === 0) {
      return new Map();
    }

    const rows = await tx
      .selectFrom('menu_items')
      .select(['id', 'name', 'price', 'active'])
      .where('id', 'in', ids)
      .orderBy('id')
      .forShare()
      .execute();

    return new Map(rows.map((row): [string, LockedMenuItem] => [row.id, { active: row.active, name: row.name, price: row.price }]));
  }
}

/**
 * Binds the two order ports that production does not bind yet. Global, so that the providers of
 * OrderCreationModule can inject them: import it next to OrderCreationModule in a test module.
 *
 * - MENU_ITEMS_FOR_ORDER: SqlMenuItemsForOrder.
 * - INGREDIENTS_FOR_ORDER: the real IngredientsService (#170), with its STOCK_RECORDS port bound to
 *   InventoryService as its own documentation asks (stock-records.ts), and its INGREDIENT_AUDIT
 *   port (#174) bound to AuditService as ingredient-audit.ts asks.
 */
@Global()
@Module({
  imports: [DatabaseModule, AuditModule, InventoryModule],
  providers: [
    SqlMenuItemsForOrder,
    IngredientsService,
    { provide: STOCK_RECORDS, useExisting: InventoryService },
    { provide: INGREDIENT_AUDIT, useExisting: AuditService },
    { provide: MENU_ITEMS_FOR_ORDER, useExisting: SqlMenuItemsForOrder },
    { provide: INGREDIENTS_FOR_ORDER, useExisting: IngredientsService },
  ],
  exports: [MENU_ITEMS_FOR_ORDER, INGREDIENTS_FOR_ORDER],
})
export class OrderCreationTestPortsModule {}
