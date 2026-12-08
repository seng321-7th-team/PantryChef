import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { API_PREFIX } from '../../app.setup';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser, Roles } from '../../auth/decorators';
import { CreateIngredientDto } from './create-ingredient.dto';
import { IngredientIdParamsDto } from './ingredient-id-params.dto';
import type { Ingredient, IngredientPage } from './ingredient.types';
import { IngredientsService } from './ingredients.service';
import { ListIngredientsQueryDto } from './list-ingredients-query.dto';
import { UpdateIngredientDto } from './update-ingredient.dto';

/** Tag `Ingredients` in api/openapi.yaml. Managers write; managers, chefs and waiters read. */
@Controller('ingredients')
export class IngredientsController {
  constructor(private readonly ingredients: IngredientsService) {}

  /** POST /v1/ingredients (operationId createIngredient): the ingredient and its zero stock row. */
  @Roles('MANAGER')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createIngredient(@Body() body: CreateIngredientDto, @Res({ passthrough: true }) response: Response): Promise<Ingredient> {
    const ingredient = await this.ingredients.createIngredient({
      name: body.name,
      unit: body.unit,
      lowStockThreshold: body.lowStockThreshold,
    });
    response.location(`/${API_PREFIX}/ingredients/${ingredient.id}`);
    return ingredient;
  }

  /** GET /v1/ingredients (operationId listIngredients). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get()
  listIngredients(@Query() query: ListIngredientsQueryDto): Promise<IngredientPage> {
    return this.ingredients.listIngredients({
      page: query.page,
      size: query.size,
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.active !== undefined ? { active: query.active } : {}),
    });
  }

  /** GET /v1/ingredients/{ingredientId} (operationId getIngredient). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get(':ingredientId')
  getIngredient(@Param() params: IngredientIdParamsDto): Promise<Ingredient> {
    return this.ingredients.getIngredient(params.ingredientId);
  }

  /** PUT /v1/ingredients/{ingredientId} (operationId updateIngredient): stock is not changed here. */
  @Roles('MANAGER')
  @Put(':ingredientId')
  updateIngredient(
    @Param() params: IngredientIdParamsDto,
    @Body() body: UpdateIngredientDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Ingredient> {
    return this.ingredients.updateIngredient(
      params.ingredientId,
      { name: body.name, unit: body.unit, lowStockThreshold: body.lowStockThreshold, active: body.active },
      user.id,
    );
  }

  /** DELETE /v1/ingredients/{ingredientId} (operationId deactivateIngredient): soft delete, `200` with the ingredient. */
  @Roles('MANAGER')
  @Delete(':ingredientId')
  deactivateIngredient(@Param() params: IngredientIdParamsDto, @CurrentUser() user: AuthenticatedUser): Promise<Ingredient> {
    return this.ingredients.deactivateIngredient(params.ingredientId, user.id);
  }
}
