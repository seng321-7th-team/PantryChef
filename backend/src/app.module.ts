import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { validateEnvironment } from './config/environment';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { OrderCreationModule } from './orders/order-creation.module';
import { OrdersModule } from './orders/orders.module';
import { UsersModule } from './users/users.module';

/**
 * Modular monolith (ADR-002): one process, one database, modules talk to each
 * other only through exported services.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // backend/.env first, then the repository root .env that docker-compose also reads.
      envFilePath: ['.env', '../.env'],
      validate: validateEnvironment,
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    UsersModule,
    CatalogModule,
    OrdersModule,
    OrderCreationModule,
    InventoryModule,
    AuditModule,
  ],
})
export class AppModule {}
