import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../database/database.types';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { readVariableOrFile } from '../config/file-variable';
import { MigrationRunner } from '../database/migrator';
import { DatabaseService } from '../database/database.service';
import { hashPassword } from '../auth/password-hash';
import { InventoryService } from '../inventory/inventory.service';
import { RecipesService } from '../catalog/recipes/recipes.service';

export async function seedDemoData(
  db: Kysely<Database>,
  inventoryService: InventoryService,
  recipesService: RecipesService,
  demoPassword: string,
): Promise<void> {
  if (!demoPassword) {
    throw new Error('DEMO_SEED_PASSWORD is required to create demo accounts.');
  }

  const passwordHash = await hashPassword(demoPassword);

  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('users')
      .values([
        {
          username: 'demo_waiter',
          full_name: 'Demo Waiter',
          role: 'WAITER',
          password_hash: passwordHash,
        },
        {
          username: 'demo_chef',
          full_name: 'Demo Chef',
          role: 'CHEF',
          password_hash: passwordHash,
        },
        {
          username: 'demo_manager',
          full_name: 'Demo Manager',
          role: 'MANAGER',
          password_hash: passwordHash,
        },
        {
          username: 'demo_waiter_late_cancel',
          full_name: 'Demo Waiter (Late Cancel)',
          role: 'WAITER',
          password_hash: passwordHash,
        },
      ])
      .onConflict((conflict) => conflict.column('username').doNothing())
      .execute();

    const waiter = await trx
      .selectFrom('users')
      .select('id')
      .where('username', '=', 'demo_waiter_late_cancel')
      .executeTakeFirstOrThrow();

    await trx
      .insertInto('user_permissions')
      .values({
        user_id: waiter.id,
        permission: 'ORDER_LATE_CANCEL',
      })
      .onConflict((conflict) => conflict.doNothing())
      .execute();

    const manager = await trx
      .selectFrom('users')
      .select('id')
      .where('username', '=', 'demo_manager')
      .executeTakeFirstOrThrow();

    await trx
      .insertInto('ingredients')
      .values({
        name: 'Tomato',
        unit: 'g',
        low_stock_threshold: '200',
      })
      .onConflict((conflict) => conflict.doNothing())
      .execute();

    const tomato = await trx
      .selectFrom('ingredients')
      .select('id')
      .where(sql<string>`lower(name)`, '=', 'tomato')
      .executeTakeFirstOrThrow();

    const existingInventory = await trx
      .selectFrom('inventory')
      .select('ingredient_id')
      .where('ingredient_id', '=', tomato.id)
      .executeTakeFirst();

    if (!existingInventory) {
      await inventoryService.createStockRecord(trx, tomato.id);
    }

    const menuItemName = 'Tomato Soup';

    let menuItem = await trx
      .selectFrom('menu_items')
      .select('id')
      .where('name', '=', menuItemName)
      .executeTakeFirst();

    if (!menuItem) {
      menuItem = await trx
        .insertInto('menu_items')
        .values({
          id: randomUUID(),
          name: menuItemName,
          description: null,
          price: '80.00',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
    }

    const existingRecipe = await trx
      .selectFrom('recipes')
      .select('version')
      .where('menu_item_id', '=', menuItem.id)
      .executeTakeFirst();

    if (!existingRecipe) {
      await recipesService.createFirstVersion(
        trx,
        menuItem.id,
        {
          lines: [
            {
              ingredientId: tomato.id,
              quantity: 300,
            },
          ],
        },
        manager.id,
      );
    }
  });
}

/**
 * Seeds only a database that has no users yet (IR-02). A restart therefore never brings back demo
 * records that were renamed or removed in the meantime. Returns whether the data was loaded.
 */
export async function seedEmptyDatabase(
  db: Kysely<Database>,
  inventoryService: InventoryService,
  recipesService: RecipesService,
  demoPassword: string,
): Promise<boolean> {
  const user = await db.selectFrom('users').select('id').limit(1).executeTakeFirst();

  if (user) {
    return false;
  }

  await seedDemoData(db, inventoryService, recipesService, demoPassword);
  return true;
}

/** Called by main.ts after the migrations when SEED_DEMO_DATA is true (docker compose). */
export async function seedOnFirstStart(app: INestApplicationContext): Promise<void> {
  const seeded = await seedEmptyDatabase(
    app.get(DatabaseService).db,
    app.get(InventoryService),
    app.get(RecipesService),
    readVariableOrFile(process.env, 'DEMO_SEED_PASSWORD'),
  );

  Logger.log(
    seeded
      ? 'First start: demo data loaded. The README shows the demo accounts and their password.'
      : 'The database already has data, demo seed skipped.',
    'Seed',
  );
}

async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    await app.get(MigrationRunner).migrateToLatest();

    const { db } = app.get(DatabaseService);
    const inventoryService = app.get(InventoryService);
    const recipesService = app.get(RecipesService);

    const demoPassword = readVariableOrFile(process.env, 'DEMO_SEED_PASSWORD');

    await seedDemoData(db, inventoryService, recipesService, demoPassword);

    Logger.log('Demo seed completed successfully.', 'Seed');
    Logger.log(
      'Opening stock must be recorded through the Manager inventory API.',
      'Seed',
    );
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  seed().catch((error: unknown) => {
    Logger.error(
      'Seed failed',
      error instanceof Error ? error.stack : String(error),
      'Seed',
    );

    process.exitCode = 1;
  });
}
