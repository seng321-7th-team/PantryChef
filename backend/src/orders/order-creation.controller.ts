import { Body, Controller, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser, Roles } from '../auth/decorators';
import type { JsonValue } from '../database/database.types';
import { CreateOrderDto } from './dto/create-order.dto';
import { IdempotencyKey } from './idempotency/idempotency-key.decorator';
import type { Order } from './order.types';
import { OrdersService } from './orders.service';

/** `true` on a replayed response only (contract `IdempotentReplayed`). */
export const IDEMPOTENT_REPLAYED_HEADER = 'Idempotent-Replayed';

/** Tag `Orders` in api/openapi.yaml (contract 0.4.0): order creation. */
@Controller('orders')
export class OrderCreationController {
  constructor(private readonly orders: OrdersService) {}

  /**
   * POST /v1/orders (operationId createOrder). Roles: WAITER.
   *
   * `401` and `403` come from the global guards; a missing or invalid `Idempotency-Key` (`400`)
   * comes before body validation (`422 VALIDATION_FAILED`); both before the key is looked at.
   * The answer is `201` with `Location`, and `Idempotent-Replayed: true` only on a replay. The
   * status is the route default: `POST /orders` stores no other.
   */
  @Roles('WAITER')
  @Post()
  async createOrder(
    @IdempotencyKey() idempotencyKey: string,
    @Body() order: CreateOrderDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Order | JsonValue> {
    const result = await this.orders.createOrder({ userId: user.id, idempotencyKey, order });
    for (const [name, value] of Object.entries(result.headers)) {
      response.setHeader(name, value);
    }
    if (result.replayed) {
      response.setHeader(IDEMPOTENT_REPLAYED_HEADER, 'true');
    }
    return result.body;
  }
}
