import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { API_PREFIX } from '../../app.setup';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser, Roles } from '../../auth/decorators';
import { CreateMenuItemDto } from './create-menu-item.dto';
import { ListMenuItemsQueryDto } from './list-menu-items-query.dto';
import { MenuItemIdParamsDto } from './menu-item-id-params.dto';
import type { MenuItem, MenuItemPage } from './menu-item.types';
import { MenuItemsService } from './menu-items.service';
import { UpdateMenuItemDto } from './update-menu-item.dto';

/**
 * Tag `Menu Items` in api/openapi.yaml: create, read, update (`PUT`) and archive (`DELETE`).
 * Writes are for managers only.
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

  /** PUT /v1/menu-items/{menuItemId} (operationId updateMenuItem): `200` with the updated item. */
  @Roles('MANAGER')
  @Put(':menuItemId')
  updateMenuItem(@Param() params: MenuItemIdParamsDto, @Body() body: UpdateMenuItemDto): Promise<MenuItem> {
    return this.menuItems.updateMenuItem(params.menuItemId, {
      name: body.name,
      price: body.price,
      active: body.active,
      ...(body.description !== undefined ? { description: body.description } : {}),
    });
  }

  /** DELETE /v1/menu-items/{menuItemId} (operationId deleteMenuItem): archives the item, `204`. */
  @Roles('MANAGER')
  @Delete(':menuItemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async archiveMenuItem(@Param() params: MenuItemIdParamsDto): Promise<void> {
    await this.menuItems.archiveMenuItem(params.menuItemId);
  }
}
