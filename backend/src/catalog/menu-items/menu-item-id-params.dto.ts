import { IsUUID } from 'class-validator';

/** Path of `/menu-items/{menuItemId}` (`MenuItemId` in api/openapi.yaml): any UUID version. */
export class MenuItemIdParamsDto {
  @IsUUID()
  menuItemId!: string;
}
