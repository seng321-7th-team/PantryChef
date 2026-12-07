import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser, Roles } from '../auth/decorators';
import { IngredientIdParamDto, ListInventoryQueryDto, ListStockMovementsQueryDto } from './inventory-query.dto';
import { InventoryService } from './inventory.service';
import type {
  InventoryItem,
  InventoryItemPage,
  LowStockAlertList,
  StockMovement,
  StockMovementPage,
} from './inventory.types';
import { StockAdjustmentInputDto } from './stock-adjustment-input.dto';

/** Tag `Inventory` in api/openapi.yaml (S3-37B, S3-38). */
@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  /** GET /v1/inventory (operationId listInventory). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get('inventory')
  listInventory(@Query() query: ListInventoryQueryDto): Promise<InventoryItemPage> {
    return this.inventory.listInventory(query);
  }

  /** GET /v1/ingredients/{ingredientId}/stock (operationId getInventoryItem). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get('ingredients/:ingredientId/stock')
  getInventoryItem(@Param() params: IngredientIdParamDto): Promise<InventoryItem> {
    return this.inventory.getInventoryItem(params.ingredientId);
  }

  /** POST /v1/inventory/adjustments (operationId createStockAdjustment). */
  @Roles('MANAGER')
  @Post('inventory/adjustments')
  createStockAdjustment(
    @Body() body: StockAdjustmentInputDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StockMovement> {
    return this.inventory.adjustStock(body, user.id);
  }

  /** GET /v1/inventory/movements (operationId listStockMovements). */
  @Roles('MANAGER')
  @Get('inventory/movements')
  listStockMovements(@Query() query: ListStockMovementsQueryDto): Promise<StockMovementPage> {
    return this.inventory.listStockMovements(query);
  }

  /** GET /v1/inventory/low-stock-alerts (operationId listLowStockAlerts). */
  @Roles('MANAGER')
  @Get('inventory/low-stock-alerts')
  listLowStockAlerts(): Promise<LowStockAlertList> {
    return this.inventory.listLowStockAlerts();
  }
}
