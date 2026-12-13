import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsString,
  IsUUID,
  Max,
  Min,
  NotContains,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MaxCodePoints } from '../../inventory/stock-adjustment-input.dto';

/** Limits of `OrderCreate` and `OrderItemInput` in api/openapi.yaml 0.4.0. */
export const ORDER_ITEMS_MIN = 1;
export const ORDER_ITEMS_MAX = 50;
export const ORDER_ITEM_QUANTITY_MIN = 1;
export const ORDER_ITEM_QUANTITY_MAX = 50;
export const TABLE_LABEL_MAX_LENGTH = 20;
export const ORDER_NOTE_MAX_LENGTH = 500;
export const ORDER_ITEM_NOTE_MAX_LENGTH = 200;

/** Optional properties may be left out, but not sent as `null`: the contract type is `string`. */
const isSent = (_body: object, value: unknown): boolean => value !== undefined;

/**
 * `OrderItemInput` in api/openapi.yaml 0.4.0. Lengths count Unicode code points, like the
 * contract's `maxLength` and PostgreSQL `varchar(n)` (`order_items.note varchar(200)`). A NUL
 * character, which PostgreSQL text cannot store, fails validation instead of reaching the database.
 */
export class OrderItemInputDto {
  @IsUUID('all')
  menuItemId!: string;

  @IsInt()
  @Min(ORDER_ITEM_QUANTITY_MIN)
  @Max(ORDER_ITEM_QUANTITY_MAX)
  quantity!: number;

  @ValidateIf(isSent)
  @IsString()
  @MaxCodePoints(ORDER_ITEM_NOTE_MAX_LENGTH)
  @NotContains('\0')
  note?: string;
}

/**
 * `OrderCreate` in api/openapi.yaml 0.4.0: the body of `POST /orders`. Every failure, an unknown
 * field included, is `422 VALIDATION_FAILED` with `errors[]` (ContractValidationPipe). Items keep
 * the request order; it becomes `order_items.line_no` and the order of `Order.items`.
 */
export class CreateOrderDto {
  @ValidateIf(isSent)
  @IsString()
  @MaxCodePoints(TABLE_LABEL_MAX_LENGTH)
  @NotContains('\0')
  tableLabel?: string;

  @ValidateIf(isSent)
  @IsString()
  @MaxCodePoints(ORDER_NOTE_MAX_LENGTH)
  @NotContains('\0')
  note?: string;

  @IsArray()
  @ArrayMinSize(ORDER_ITEMS_MIN)
  @ArrayMaxSize(ORDER_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];
}
