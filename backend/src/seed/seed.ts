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
  .onConflict((conflict) => conflict.doNothing())
  .execute();

const menuItemName = 'Tomato Soup';
const existingMenuItem = await db
  .selectFrom('menu_items')
  .select('id')
  .where('name', '=', menuItemName)
  .executeTakeFirst();

if (!existingMenuItem) {
  await db
    .insertInto('menu_items')
    .values({
      id: 'a0b948fb-ace0-4c62-9879-1d4ebf55ed8b',
      name: menuItemName,
      description: null,
      price: '80.00',
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .execute();
}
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