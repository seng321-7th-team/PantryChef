import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { RecipesService } from '../catalog/recipes/recipes.service';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryService } from '../inventory/inventory.service';
import { UsersModule } from '../users/users.module';
import { IdempotencyService } from './idempotency/idempotency.service';
import { OrderCreationController } from './order-creation.controller';
import { CURRENT_RECIPES_FOR_ORDER, STOCK_ROWS_FOR_ORDER } from './order-ports';
import { OrderQueriesService } from './order-queries.service';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

/*
 * POST /orders (S3-16), kept apart from OrdersModule while two ports have no production binding
 * (S3-16 decision K10: no temporary production adapter). Until then AppModule does not import this
 * module, so the application starts without it; the tests provide the two ports themselves
 * (backend/test/support/order-creation-ports.ts).
 *
 * To do once #175 (`CatalogService.lockMenuItemsForOrder`) is merged; CatalogModule is already
 * imported below, for RecipesService:
 *
 *   providers: { provide: MENU_ITEMS_FOR_ORDER, useExisting: CatalogService },
 *   providers: { provide: INGREDIENTS_FOR_ORDER, useExisting: IngredientsService },  // once CatalogModule exports it
 *   AppModule: imports: [..., OrderCreationModule],
 *
 * IngredientsService (#170) is merged but no module provides it yet, so its port waits as well.
 */
@Module({
  imports: [DatabaseModule, UsersModule, CatalogModule, InventoryModule],
  controllers: [OrderCreationController],
  providers: [
    OrdersService,
    IdempotencyService,
    OrdersRepository,
    OrderQueriesService,
    { provide: CURRENT_RECIPES_FOR_ORDER, useExisting: RecipesService },
    { provide: STOCK_ROWS_FOR_ORDER, useExisting: InventoryService },
  ],
})
export class OrderCreationModule {}
