import { Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';

/**
 * `Idempotency-Key` records (ADR-005). Shared by order creation (`POST /orders`, S3-16) and status
 * changes (`PATCH /orders/{orderId}/status`, S3-17/S3-18). IdempotencyService works only in the
 * caller's transaction, so it needs no other provider.
 */
@Module({
  providers: [IdempotencyService],
  exports: [IdempotencyService],
})
export class IdempotencyModule {}
