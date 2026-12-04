import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { InventoryService } from './inventory.service';

/**
 * Stock levels, reservations, stock movements and low-stock alerts (ADR-002).
 * S3-37B: InventoryService (adjustments, stock rows for new ingredients, stock reads),
 * exported for the catalog (S3-37A) and orders (S3-16 to S3-18) modules.
 * Reservations come with S3-16/S3-17, movements and low-stock alerts with S3-38.
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
