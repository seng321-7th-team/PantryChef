import { Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/**
 * Immutable audit entries for sensitive operations (ADR-002).
 * Other modules import this module and call `AuditService.record()` inside their own
 * transaction (S3-38, #120). `GET /audit-logs` comes later in S3-38.
 */
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
