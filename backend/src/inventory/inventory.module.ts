import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { ReservationsService } from './reservations.service';

/**
 * Stock levels, reservations, stock movements and low-stock alerts (ADR-002).
 * InventoryService: adjustments, stock rows for new ingredients and stock reads (S3-37B),
 * stock movement history and low-stock alerts (S3-38). Exported for the catalog (S3-37A) and
 * orders (S3-16 to S3-18) modules. Reservations come with S3-16/S3-17.
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [InventoryController],
  providers: [InventoryService, ReservationsService],
  exports: [InventoryService, ReservationsService],
})
export class InventoryModule {}
