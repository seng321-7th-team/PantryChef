import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/environment';
import { createKysely } from './create-kysely';
import { KYSELY } from './database.constants';
import { DatabaseService } from './database.service';
import { MigrationRunner } from './migrator';

/**
 * Shared database access (ADR-001, ADR-002): one Kysely instance and one
 * PostgreSQL pool for the whole process, so modules can share a transaction.
 * Import this module where a service needs DatabaseService.
 */
@Module({
  providers: [
    {
      provide: KYSELY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) =>
        createKysely(config.get('DATABASE_URL', { infer: true })),
    },
    DatabaseService,
    MigrationRunner,
  ],
  exports: [DatabaseService, MigrationRunner],
})
export class DatabaseModule {}
