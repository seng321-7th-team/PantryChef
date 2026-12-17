import { HttpStatus } from '@nestjs/common';
import { ArrayUnique, IsArray, IsBoolean, IsIn, ValidateIf } from 'class-validator';
import { PERMISSIONS } from '../../auth/authenticated-user';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import type { Permission } from '../../database/database.types';

/**
 * Body of `PUT /users/{userId}` (`UserUpdate` in api/openapi.yaml 0.5.0): `active`, `permissions`
 * or both. Both may be left out but neither may be `null`. Any other field (`role`, `fullName`,
 * `password`, …) is rejected with `422 VALIDATION_FAILED` by the validation pipe
 * (`forbidNonWhitelisted`); an empty body is rejected by `toUserUpdate`.
 */
export class UpdateUserDto {
  /** `false` deactivates the account, `true` reactivates it. */
  @ValidateIf((dto: UpdateUserDto) => dto.active !== undefined)
  @IsBoolean()
  active?: boolean;

  /** The complete new permission list (`uniqueItems`); `[]` removes every permission. */
  @ValidateIf((dto: UpdateUserDto) => dto.permissions !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISSIONS, { each: true })
  permissions?: Permission[];
}

/** A validated `UserUpdate` with at least one field. */
export interface UserUpdateInput {
  active?: boolean;
  permissions?: readonly Permission[];
}

export const EMPTY_UPDATE_MESSAGE = 'Send active, permissions or both.';

/**
 * `minProperties: 1` of `UserUpdate`: an empty body is `422 VALIDATION_FAILED`, with one `errors[]`
 * entry for each field that could have been sent.
 */
export function toUserUpdate(body: UpdateUserDto): UserUpdateInput {
  if (body.active === undefined && body.permissions === undefined) {
    throw new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.VALIDATION_FAILED, 'Validation failed', {
      detail: 'One or more fields are invalid.',
      errors: [
        { field: 'active', message: EMPTY_UPDATE_MESSAGE },
        { field: 'permissions', message: EMPTY_UPDATE_MESSAGE },
      ],
    });
  }
  return {
    ...(body.active !== undefined ? { active: body.active } : {}),
    ...(body.permissions !== undefined ? { permissions: body.permissions } : {}),
  };
}
