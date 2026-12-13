import { Body, Controller, Patch, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser, Roles } from '../auth/decorators';
import type { JsonValue } from '../database/database.types';
import { OrderStatusUpdateDto } from './dto/order-status-update.dto';
import { IDEMPOTENT_REPLAYED_HEADER } from './idempotency/idempotency-key.decorator';
import { OrderStatusRequestParams, type OrderStatusParams } from './order-status-params.decorator';
import { OrderStatusService } from './order-status.service';
import type { Order } from './order.types';

/** Tag `Orders` in api/openapi.yaml (contract 0.4.0): status changes (S3-17, S3-18). */
@Controller('orders')
export class OrderStatusController {
  constructor(private readonly status: OrderStatusService) {}

  /**
   * PATCH /v1/orders/{orderId}/status (operationId updateOrderStatus). Roles: MANAGER, CHEF,
   * WAITER; which target each role may request depends on the target and is decided by the
   * service after the order lookup (`404` comes before `403`, contract error precedence).
   *
   * `401` comes from the global guard; an invalid `orderId` or `Idempotency-Key` (`400`) comes
   * before body validation (`422 VALIDATION_FAILED`); all of them before the key or the order is
   * looked at. The answer is `200` with the `Order`, and `Idempotent-Replayed: true` only on a
   * replay; the status is the route default, since a status change stores no other.
   */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Patch(':orderId/status')
  async updateOrderStatus(
    @OrderStatusRequestParams() params: OrderStatusParams,
    @Body() update: OrderStatusUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Order | JsonValue> {
    const result = await this.status.updateStatus({ user, ...params, update });
    for (const [name, value] of Object.entries(result.headers)) {
      response.setHeader(name, value);
    }
    if (result.replayed) {
      response.setHeader(IDEMPOTENT_REPLAYED_HEADER, 'true');
    }
    return result.body;
  }
}
