import { IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto';

/** Path parameter `menuItemId` (`MenuItemId` in api/openapi.yaml). */
export class MenuItemIdParamDto {
  @IsUUID('all')
  menuItemId!: string;
}

/** Query of `GET /recipes`. */
export class ListRecipesQueryDto extends PageQueryDto {
  /** Only recipes that use this ingredient. */
  @IsOptional()
  @IsUUID('all')
  ingredientId?: string;
}
