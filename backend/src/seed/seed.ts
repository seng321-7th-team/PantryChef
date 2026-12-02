import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { MigrationRunner } from '../database/migrator';
import { DatabaseService } from '../database/database.service';

async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    await app.get(MigrationRunner).migrateToLatest();
    const { db } = app.get(DatabaseService);

await db
  .insertInto('ingredients')
  .values({
    name: 'Tomato',
    unit: 'g',
    low_stock_threshold: '200',
  })
  .onConflict((conflict) => conflict.column('name').doNothing())
  .execute();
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