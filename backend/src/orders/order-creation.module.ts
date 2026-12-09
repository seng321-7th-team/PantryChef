import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CatalogService } from '../catalog/catalog.service';
import { IngredientsService } from '../catalog/ingredients/ingredients.service';
import { RecipesService } from '../catalog/recipes/recipes.service';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryService } from '../inventory/inventory.service';
import { UsersModule } from '../users/users.module';
import { IdempotencyService } from './idempotency/idempotency.service';
import { OrderCreationController } from './order-creation.controller';
import { CURRENT_RECIPES_FOR_ORDER, INGREDIENTS_FOR_ORDER, MENU_ITEMS_FOR_ORDER, STOCK_ROWS_FOR_ORDER } from './order-ports';
import { OrderQueriesService } from './order-queries.service';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

/*
 * POST /orders (S3-16), in its own module next to OrdersModule (the read endpoints); AppModule
 * imports both. Every port of order-ports.ts is bound to the real service of its module with
 * `useExisting`, without an adapter (S3-16 decision K10):
 *
 * - MENU_ITEMS_FOR_ORDER → CatalogService and INGREDIENTS_FOR_ORDER → IngredientsService, both
 *   exported by CatalogModule since #175 (merge commit ee66561).
 * - CURRENT_RECIPES_FOR_ORDER → RecipesService (CatalogModule, #161).
 * - STOCK_ROWS_FOR_ORDER → InventoryService (InventoryModule, #162).
 */
@Module({
  imports: [DatabaseModule, UsersModule, CatalogModule, InventoryModule],
  controllers: [OrderCreationController],
  providers: [
    OrdersService,
    IdempotencyService,
    OrdersRepository,
    OrderQueriesService,
    { provide: MENU_ITEMS_FOR_ORDER, useExisting: CatalogService },
    { provide: CURRENT_RECIPES_FOR_ORDER, useExisting: RecipesService },
    { provide: STOCK_ROWS_FOR_ORDER, useExisting: InventoryService },
    { provide: INGREDIENTS_FOR_ORDER, useExisting: IngredientsService },
  ],
})
export class OrderCreationModule {}
