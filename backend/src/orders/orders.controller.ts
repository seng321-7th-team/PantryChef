import { Controller, Get, Param, Query } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { OrderIdParamDto } from './dto/order-id-param.dto';
import { OrderQueriesService } from './order-queries.service';
import type { Order, OrderPage } from './order.types';

/** Tag `Orders` in api/openapi.yaml (contract 0.3.0): the read operations. */
@Controller('orders')
export class OrdersController {
  constructor(private readonly queries: OrderQueriesService) {}

  /** GET /v1/orders (operationId listOrders). Roles: MANAGER, CHEF, WAITER. */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get()
  listOrders(@Query() query: ListOrdersQueryDto): Promise<OrderPage> {
    return this.queries.listOrders(query);
  }

  /** GET /v1/orders/{orderId} (operationId getOrder). Roles: MANAGER, CHEF, WAITER. */
  @Roles('MANAGER', 'CHEF', 'WAITER')
  @Get(':orderId')
  getOrder(@Param() params: OrderIdParamDto): Promise<Order> {
    return this.queries.getOrder(params.orderId);
  }
}
