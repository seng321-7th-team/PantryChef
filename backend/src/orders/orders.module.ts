import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { UsersModule } from '../users/users.module';
import { IdempotencyCleanupService } from './idempotency/idempotency-cleanup.service';
import { OrderQueriesService } from './order-queries.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';

/**
 * Orders, status transitions, idempotency and transaction orchestration (ADR-002).
 * S3-16 part 1: the read endpoints `GET /orders` and `GET /orders/{orderId}`. Order creation
 * (S3-16), status transitions (S3-17) and cancellation (S3-18) follow.
 * Other modules use OrderLookupModule, not this module.
 */
@Module({
  imports: [DatabaseModule, UsersModule],
  controllers: [OrdersController],
  providers: [OrdersRepository, OrderQueriesService, IdempotencyCleanupService],
})
export class OrdersModule {}
