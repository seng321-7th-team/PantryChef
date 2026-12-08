import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { UsersModule } from '../users/users.module';
import { IdempotencyCleanupService } from './idempotency/idempotency-cleanup.service';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { OrderQueriesService } from './order-queries.service';
import { OrderStatusController } from './order-status.controller';
import { OrderStatusService } from './order-status.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';

/**
 * Orders, status transitions, idempotency and transaction orchestration (ADR-002).
 * The read endpoints `GET /orders` and `GET /orders/{orderId}` (S3-16), the status changes
 * `PATCH /orders/{orderId}/status` (S3-17, S3-18) and the hourly removal of expired
 * `Idempotency-Key` records (IdempotencyCleanupService, #213). Order creation (`POST /orders`,
 * S3-16) is in OrderCreationModule; both modules import IdempotencyModule.
 * Other modules use OrderLookupModule, not this module.
 */
@Module({
  imports: [DatabaseModule, UsersModule, InventoryModule, IdempotencyModule, AuditModule],
  controllers: [OrdersController, OrderStatusController],
  providers: [OrdersRepository, OrderQueriesService, OrderStatusService, IdempotencyCleanupService],
})
export class OrdersModule {}
