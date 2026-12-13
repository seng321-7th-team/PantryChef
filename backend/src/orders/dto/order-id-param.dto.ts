import { IsUUID } from 'class-validator';

/** Path parameter `orderId` (`OrderId` in api/openapi.yaml): not a UUID → `400 VALIDATION_FAILED`. */
export class OrderIdParamDto {
  @IsUUID()
  orderId!: string;
}
