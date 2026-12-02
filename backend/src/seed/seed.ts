import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { MigrationRunner } from '../database/migrator';

async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    await app.get(MigrationRunner).migrateToLatest();
  } finally {
    await app.close();
  }
}

seed().catch((error: unknown) => {
  Logger.error(
    'Seed failed',
    error instanceof Error ? error.stack : String(error),
    'Seed',
  );
  process.exitCode = 1;
});