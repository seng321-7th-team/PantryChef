import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';
import { AuditService } from './audit.service';

/**
 * Immutable audit entries for sensitive operations (ADR-002).
 * Other modules import this module and call `AuditService.record()` inside their own
 * transaction (S3-38, #120). AuditLogsService reads them for `GET /audit-logs`.
 */
@Module({
  imports: [DatabaseModule],
  controllers: [AuditLogsController],
  providers: [AuditService, AuditLogsService],
  exports: [AuditService],
})
export class AuditModule {}
