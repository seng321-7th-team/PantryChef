import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { MigrationRunner } from '../database/migrator';
import { DatabaseService } from '../database/database.service';
import { hashPassword } from '../auth/password-hash';

async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    await app.get(MigrationRunner).migrateToLatest();
    const { db } = app.get(DatabaseService);
    const demoPassword = process.env.DEMO_SEED_PASSWORD;
    if (!demoPassword) {
      throw new Error('DEMO_SEED_PASSWORD is required to create demo accounts.');
    }

    const passwordHash = await hashPassword(demoPassword);

    await db
      .insertInto('users')
      .values([
        { username: 'demo_waiter', full_name: 'Demo Waiter', role: 'WAITER', password_hash: passwordHash },
        { username: 'demo_chef', full_name: 'Demo Chef', role: 'CHEF', password_hash: passwordHash },
        { username: 'demo_manager', full_name: 'Demo Manager', role: 'MANAGER', password_hash: passwordHash },
      ])
      .onConflict((conflict) => conflict.column('username').doNothing())
      .execute();
    await db.transaction().execute(async (trx) => {
      const waiter = await trx
        .insertInto('users')
        .values({
          username: 'demo_waiter_late_cancel',
          full_name: 'Demo Waiter (Late Cancel)',
          password_hash: passwordHash,
          role: 'WAITER',
        })
        .onConflict((conflict) => conflict.column('username').doNothing())
        .returning('id')
        .executeTakeFirst();

      if (waiter) {
        await trx
          .insertInto('user_permissions')
          .values({
            user_id: waiter.id,
            permission: 'ORDER_LATE_CANCEL',
          })
          .execute();
      }
    });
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