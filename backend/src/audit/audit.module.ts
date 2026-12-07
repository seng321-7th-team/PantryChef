import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditLogsService } from './audit-logs.service';
import { AuditService } from './audit.service';

/**
 * Immutable audit entries for sensitive operations (ADR-002).
 * Other modules import this module and call `AuditService.record()` inside their own
 * transaction (S3-38, #120). AuditLogsService reads them for `GET /audit-logs`; its controller
 * comes with S3-40 auth (#144).
 */
@Module({
  imports: [DatabaseModule],
  providers: [AuditService, AuditLogsService],
  exports: [AuditService],
})
export class AuditModule {}
