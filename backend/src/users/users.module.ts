import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { StaffService } from './staff.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/**
 * Staff accounts, roles and the ORDER_LATE_CANCEL permission (ADR-002).
 * UsersService is the read port other modules use (sign-in, the per-request account check,
 * `UserSummary` in history). StaffService serves the manager operations of the contract's `Users`
 * tag (S4-16, #283); accounts are still created by seed data (`POST /users` is planned).
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [UsersController],
  providers: [UsersService, StaffService],
  exports: [UsersService],
})
export class UsersModule {}
