import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { AuditLogsService, type AuditLogPage } from './audit-logs.service';
import { ListAuditLogsQueryDto } from './audit-query.dto';

/** Tag `Audit` in api/openapi.yaml (S3-38). */
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  /** GET /v1/audit-logs (operationId listAuditLogs). */
  @Roles('MANAGER')
  @Get()
  listAuditLogs(@Query() query: ListAuditLogsQueryDto): Promise<AuditLogPage> {
    return this.auditLogs.listAuditLogs(query);
  }
}
