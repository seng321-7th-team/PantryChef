import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser, Roles } from '../auth/decorators';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { toUserUpdate, UpdateUserDto } from './dto/update-user.dto';
import { UserIdParamsDto } from './dto/user-id-params.dto';
import { StaffService, type UserPage } from './staff.service';
import type { UserProfile } from './users.service';

/**
 * Tag `Users` in api/openapi.yaml 0.5.0: staff accounts, for managers only (S4-16, #283).
 * `POST /users` is `x-pantrychef-status: planned` and not implemented (S4-01, #265).
 */
@Roles('MANAGER')
@Controller('users')
export class UsersController {
  constructor(private readonly staff: StaffService) {}

  /** GET /v1/users (operationId listUsers). */
  @Get()
  listUsers(@Query() query: ListUsersQueryDto): Promise<UserPage> {
    return this.staff.listUsers({
      page: query.page,
      size: query.size,
      ...(query.role !== undefined ? { role: query.role } : {}),
      ...(query.active !== undefined ? { active: query.active } : {}),
    });
  }

  /** GET /v1/users/{userId} (operationId getUser). */
  @Get(':userId')
  getUser(@Param() params: UserIdParamsDto): Promise<UserProfile> {
    return this.staff.getUser(params.userId);
  }

  /**
   * PUT /v1/users/{userId} (operationId updateUser): `active` and `permissions` only; `200` with the
   * user after the change, or unchanged when nothing changed.
   */
  @Put(':userId')
  updateUser(
    @Param() params: UserIdParamsDto,
    @Body() body: UpdateUserDto,
    @CurrentUser() caller: AuthenticatedUser,
  ): Promise<UserProfile> {
    return this.staff.updateUser(params.userId, toUserUpdate(body), caller.id);
  }
}
