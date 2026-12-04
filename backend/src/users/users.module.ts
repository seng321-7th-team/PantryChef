import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { UsersService } from './users.service';

/**
 * Staff accounts, roles and the ORDER_LATE_CANCEL permission (ADR-002).
 * Read-only in the MVP: accounts come from seed data, and the /users operations
 * of the contract are not implemented (x-mvp-scope: final).
 */
@Module({
  imports: [DatabaseModule],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
