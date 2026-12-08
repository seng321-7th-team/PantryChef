import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { API_PREFIX } from '../../app.setup';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser, Roles } from '../../auth/decorators';
import { CreateMenuItemDto } from './create-menu-item.dto';
import { ListMenuItemsQueryDto } from './list-menu-items-query.dto';
import { MenuItemIdParamsDto } from './menu-item-id-params.dto';
import type { MenuItem, MenuItemPage } from './menu-item.types';
import { MenuItemsService } from './menu-items.service';

/**
 * Tag `Menu Items` in api/openapi.yaml: create and read. `PUT` and `DELETE /menu-items/{menuItemId}`
 * (update and archive) are not served yet: MenuItemsService has no update or archive operation.
 */
@Controller('menu-items')
export class MenuItemsController {
  constructor(private readonly menuItems: MenuItemsService) {}

  /** POST /v1/menu-items (operationId createMenuItem): the menu item and its recipe version 1. */
  @Roles('MANAGER')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createMenuItem(
    @Body() body: CreateMenuItemDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MenuItem> {
    const menuItem = await this.menuItems.createMenuItem(
      {
        name: body.name,
        price: body.price,
        recipe: body.recipe,
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
      },
      user.id,
    );
    response.location(`/${API_PREFIX}/menu-items/${menuItem.id}`);
    return menuItem;
  }

  /** GET /v1/menu-items (operationId listMenuItems). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get()
  listMenuItems(@Query() query: ListMenuItemsQueryDto): Promise<MenuItemPage> {
    return this.menuItems.listMenuItems({
      page: query.page,
      size: query.size,
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.active !== undefined ? { active: query.active } : {}),
    });
  }

  /** GET /v1/menu-items/{menuItemId} (operationId getMenuItem). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get(':menuItemId')
  getMenuItem(@Param() params: MenuItemIdParamsDto): Promise<MenuItem> {
    return this.menuItems.getMenuItem(params.menuItemId);
  }
}
