import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser, Roles } from '../../auth/decorators';
import { PageQueryDto } from '../../common/pagination/page-query.dto';
import { RecipeInputDto } from './recipe-input.dto';
import { ListRecipesQueryDto, MenuItemIdParamDto } from './recipe-query.dto';
import type { Recipe, RecipePage } from './recipe.types';
import { RecipesService } from './recipes.service';

/** Tag `Recipes` in api/openapi.yaml (S3-37B). */
@Controller('recipes')
export class RecipesController {
  constructor(private readonly recipes: RecipesService) {}

  /** GET /v1/recipes (operationId listRecipes). */
  @Roles('MANAGER', 'CHEF')
  @Get()
  listRecipes(@Query() query: ListRecipesQueryDto): Promise<RecipePage> {
    return this.recipes.listCurrentRecipes(query);
  }

  /** GET /v1/recipes/{menuItemId}/versions (operationId listRecipeVersions). */
  @Roles('MANAGER', 'CHEF')
  @Get(':menuItemId/versions')
  listRecipeVersions(@Param() params: MenuItemIdParamDto, @Query() query: PageQueryDto): Promise<RecipePage> {
    return this.recipes.listRecipeVersions(params.menuItemId, query);
  }

  /** GET /v1/recipes/{menuItemId} (operationId getRecipe). */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get(':menuItemId')
  getRecipe(@Param() params: MenuItemIdParamDto): Promise<Recipe> {
    return this.recipes.getCurrentRecipe(params.menuItemId);
  }

  /** PUT /v1/recipes/{menuItemId} (operationId replaceRecipe). */
  @Roles('MANAGER')
  @Put(':menuItemId')
  replaceRecipe(
    @Param() params: MenuItemIdParamDto,
    @Body() body: RecipeInputDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Recipe> {
    return this.recipes.replaceRecipe(params.menuItemId, body, user.id);
  }
}
