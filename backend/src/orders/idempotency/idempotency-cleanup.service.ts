import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'kysely';
import { DatabaseService } from '../../database/database.service';

/** Time between runs after the first run at start-up. */
export const IDEMPOTENCY_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/** The SQLSTATE or Node.js error code, if the error has one. */
function errorCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const { code } = error as { code?: unknown };
  return typeof code === 'string' ? code : undefined;
}

/**
 * Deletes idempotency records older than 24 hours (ADR-005, database-schema.md §4), once at
 * start-up and then every hour, inside the API process (ADR-002: a single process).
 *
 * - Age is measured with the database clock (`now()`), never the API's.
 * - A run that comes while the previous one is still going is skipped.
 * - A failed run is logged and the next run tries again; it never stops the API.
 * - Logs carry only the number of deleted records or the error code.
 * - It does not start by itself under Jest, which sets `NODE_ENV=test`; tests call
 *   `runOnce()` directly.
 */
@Injectable()
export class IdempotencyCleanupService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(IdempotencyCleanupService.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(private readonly database: DatabaseService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    // unref(): the timer alone does not keep the process alive.
    this.timer = setInterval(() => {
      void this.runOnce();
    }, IDEMPOTENCY_CLEANUP_INTERVAL_MS).unref();
    void this.runOnce();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /**
   * One cleanup run. Resolves to the number of deleted records, or to undefined when the run
   * is skipped (the previous one is still going) or fails. Never rejects.
   */
  async runOnce(): Promise<number | undefined> {
    if (this.running) {
      return undefined;
    }
    this.running = true;
    try {
      const { numDeletedRows } = await this.database.db
        .deleteFrom('idempotency_records')
        .where('created_at', '<', sql<Date>`now() - interval '24 hours'`)
        .executeTakeFirst();
      const deleted = Number(numDeletedRows);
      this.logger.log(`Deleted ${deleted} idempotency record(s) older than 24 hours.`);
      return deleted;
    } catch (error) {
      this.logger.error(
        `Idempotency record cleanup failed (code ${errorCodeOf(error) ?? 'none'}); the next run tries again.`,
      );
      return undefined;
    } finally {
      this.running = false;
    }
  }
}
