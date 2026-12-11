import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { Health, HealthService } from './health.service';

/**
 * GET /v1/health (operationId getHealth). Public, like POST /auth/login (ADR-003).
 * 200 with `status: UP`, or 503 with `status: DOWN`; both bodies use the
 * `Health` schema as application/json, not Problem Details.
 */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async getHealth(@Res({ passthrough: true }) response: Response): Promise<Health> {
    const result = await this.health.check();
    response.status(result.status === 'UP' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
