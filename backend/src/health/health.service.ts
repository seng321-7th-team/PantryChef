import { Injectable } from '@nestjs/common';
import { readAppVersion } from '../common/app-version';
import { DatabaseService } from '../database/database.service';

export type ComponentStatus = 'UP' | 'DOWN';

/** `Health` schema in api/openapi.yaml. */
export interface Health {
  status: ComponentStatus;
  database: ComponentStatus;
  version: string;
  checkedAt: string;
}

@Injectable()
export class HealthService {
  private readonly version = readAppVersion();

  constructor(private readonly database: DatabaseService) {}

  /** The API is UP only when its database is reachable. */
  async check(now: () => Date = () => new Date()): Promise<Health> {
    const database: ComponentStatus = (await this.database.isReachable()) ? 'UP' : 'DOWN';
    return {
      status: database,
      database,
      version: this.version,
      checkedAt: now().toISOString(),
    };
  }
}
