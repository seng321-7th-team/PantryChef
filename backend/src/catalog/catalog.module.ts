import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryService } from '../inventory/inventory.service';
import { OrderLookupModule } from '../orders/order-lookup.module';
import { CatalogService } from './catalog.service';
import { INGREDIENT_AUDIT } from './ingredients/ingredient-audit';
import { IngredientsController } from './ingredients/ingredients.controller';
import { IngredientsService } from './ingredients/ingredients.service';
import { STOCK_RECORDS } from './ingredients/stock-records';
import { MenuItemsController } from './menu-items/menu-items.controller';
import { MenuItemsService } from './menu-items/menu-items.service';
import { RecipesController } from './recipes/recipes.controller';
import { RecipesService } from './recipes/recipes.service';

/**
 * Menu items, ingredients and versioned recipes (ADR-002).
 * S3-37B: the recipe endpoints and RecipesService (exported, so the menu items API of S3-37A and
 * the orders module can use it). S3-37A: MenuItemsService (creation with recipe version 1, lookup,
 * listing), CatalogService (`lockMenuItemsForOrder` for order creation, #140) and
 * IngredientsService (#170), exported for order creation. IngredientsService creates the stock
 * row of a new ingredient through `STOCK_RECORDS`, bound to the inventory module's
 * InventoryService, and writes its audit entries through `INGREDIENT_AUDIT`, bound to the audit
 * module's AuditService. S3-37A endpoints: IngredientsController (`/ingredients`) and
 * MenuItemsController (`/menu-items`: create, read, update and archive). Archiving asks
 * OrderLookup (OrderLookupModule) for open orders; that module imports neither the catalog nor
 * the orders module, so there is no cycle.
 */
@Module({
  imports: [DatabaseModule, AuditModule, InventoryModule, OrderLookupModule],
  controllers: [RecipesController, IngredientsController, MenuItemsController],
  providers: [
    RecipesService,
    MenuItemsService,
    CatalogService,
    IngredientsService,
    { provide: STOCK_RECORDS, useExisting: InventoryService },
    { provide: INGREDIENT_AUDIT, useExisting: AuditService },
  ],
  exports: [RecipesService, MenuItemsService, CatalogService, IngredientsService],
})
export class CatalogModule {}
