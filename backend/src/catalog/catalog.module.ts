import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { CatalogService } from './catalog.service';
import { MenuItemsService } from './menu-items/menu-items.service';
import { RecipesController } from './recipes/recipes.controller';
import { RecipesService } from './recipes/recipes.service';

/**
 * Menu items, ingredients and versioned recipes (ADR-002).
 * S3-37B: the recipe endpoints and RecipesService (exported, so the menu items API of S3-37A and
 * the orders module can use it). S3-37A: MenuItemsService (creation with recipe version 1, lookup,
 * listing) and CatalogService (`lockMenuItemsForOrder` for order creation, #140). The ingredient
 * part comes with S3-37A too.
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [RecipesController],
  providers: [RecipesService, MenuItemsService, CatalogService],
  exports: [RecipesService, MenuItemsService, CatalogService],
})
export class CatalogModule {}
