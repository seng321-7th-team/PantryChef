import { IsUUID } from 'class-validator';

/**
 * Path of `/users/{userId}` (`UserId` in api/openapi.yaml 0.5.0). The contract says `format: uuid`
 * without a version, so any UUID version is accepted; anything else is `400 VALIDATION_FAILED`.
 */
export class UserIdParamsDto {
  @IsUUID()
  userId!: string;
}
