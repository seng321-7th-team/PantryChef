import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { KYSELY } from './database.constants';
import type { Database } from './database.types';

export const DEFAULT_PING_TIMEOUT_MS = 3000;

/**
 * Entry point to the database for every module. Use `db` for queries and
 * `db.transaction().execute(...)` for the transaction flows of ADR-004
 * (see backend/README.md, "Data access with Kysely").
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  constructor(@Inject(KYSELY) readonly db: Kysely<Database>) {}

  /** True when `SELECT 1` succeeds within the timeout. Never throws. */
  async isReachable(timeoutMs = DEFAULT_PING_TIMEOUT_MS): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const ping = sql`select 1`
      .execute(this.db)
      .then(() => true)
      .catch(() => false);
    try {
      return await Promise.race([ping, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
