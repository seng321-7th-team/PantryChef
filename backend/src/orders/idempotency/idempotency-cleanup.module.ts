import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { IdempotencyCleanupService } from './idempotency-cleanup.service';

/**
 * The background removal of expired `Idempotency-Key` records (ADR-005: kept for 24 hours;
 * IdempotencyCleanupService, #213), in a module of its own (S4-17, #286; decision record:
 * docs/architecture/idempotency-cleanup-module.md).
 *
 * AppModule imports it once, so the API process runs one scheduler (ADR-002: a single process).
 * OrdersModule and OrderCreationModule do not import it, so test modules built from them start no
 * scheduler. IdempotencyModule stays a provider-free service that works only in the caller's
 * transaction. Nothing is exported.
 */
@Module({
  imports: [DatabaseModule],
  providers: [IdempotencyCleanupService],
})
export class IdempotencyCleanupModule {}
