import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { UsersModule } from '../users/users.module';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { OrderQueriesService } from './order-queries.service';
import { OrderStatusController } from './order-status.controller';
import { OrderStatusService } from './order-status.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';

/**
 * Orders, status transitions, idempotency and transaction orchestration (ADR-002).
 * The read endpoints `GET /orders` and `GET /orders/{orderId}` (S3-16) and the status changes
 * `PATCH /orders/{orderId}/status` (S3-17, S3-18). Order creation (`POST /orders`, S3-16) is in
 * OrderCreationModule; both modules import IdempotencyModule.
 * The hourly removal of expired `Idempotency-Key` records (ADR-005) is in
 * IdempotencyCleanupModule, which AppModule imports (S4-17, #286), so this module runs no scheduler.
 * Other modules use OrderLookupModule, not this module.
 */
@Module({
  imports: [DatabaseModule, UsersModule, InventoryModule, IdempotencyModule, AuditModule],
  controllers: [OrdersController, OrderStatusController],
  providers: [OrdersRepository, OrderQueriesService, OrderStatusService],
})
export class OrdersModule {}
