import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { DatabaseModule } from '../database/database.module';
import type { Database } from '../database/database.types';
import { UsersModule } from '../users/users.module';
import { OrderQueriesService } from './order-queries.service';
import { OrdersRepository } from './orders.repository';

/**
 * What other modules may ask the Orders module, and nothing more (S3-16 decision K9).
 * Inject it by its class: `constructor(private readonly orderLookup: OrderLookup) {}`.
 */
export abstract class OrderLookup {
  /**
   * True when a `PENDING` or `PREPARING` order contains the menu item. Pass the caller's
   * transaction: menu item archiving locks the `menu_items` row `FOR UPDATE` first, so orders
   * that are still being created (they hold it `FOR SHARE`) commit before this check.
   */
  abstract hasOpenOrdersForMenuItem(executor: Kysely<Database>, menuItemId: string): Promise<boolean>;
}

/**
 * Exports only OrderLookup. CatalogModule imports this module, and OrdersModule may import
 * CatalogModule, without a cycle: this module imports neither of them.
 */
@Module({
  imports: [DatabaseModule, UsersModule],
  providers: [OrdersRepository, OrderQueriesService, { provide: OrderLookup, useExisting: OrderQueriesService }],
  exports: [OrderLookup],
})
export class OrderLookupModule {}
