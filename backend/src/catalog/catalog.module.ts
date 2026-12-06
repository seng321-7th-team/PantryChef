import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { RecipesService } from './recipes/recipes.service';

/**
 * Menu items, ingredients and versioned recipes (ADR-002).
 * S3-37B: RecipesService (exported, so the menu items API of S3-37A and the orders module can
 * use it). The menu item and ingredient parts come with S3-37A.
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  providers: [RecipesService],
  exports: [RecipesService],
})
export class CatalogModule {}
