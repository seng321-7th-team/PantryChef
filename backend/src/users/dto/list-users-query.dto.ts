import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { ROLES } from '../../auth/authenticated-user';
import { PageQueryDto } from '../../common/pagination/page-query.dto';
import type { Role } from '../../database/database.types';

/** Only the exact strings `true` and `false` become booleans; anything else fails `IsBoolean`. */
const toBoolean = ({ value }: { value: unknown }): unknown => (value === 'true' ? true : value === 'false' ? false : value);

/**
 * Query of `GET /users` (operationId listUsers, contract 0.5.0): the shared `Page` and `Size`
 * parameters, `role` and `active`. A declared parameter with a wrong value is
 * `400 VALIDATION_FAILED`; undeclared parameters are dropped (`ContractValidationPipe`).
 */
export class ListUsersQueryDto extends PageQueryDto {
  /** `Role`. Absent means every role. */
  @IsOptional()
  @IsIn(ROLES)
  role?: Role;

  /** Absent means active and inactive accounts. */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  active?: boolean;
}
