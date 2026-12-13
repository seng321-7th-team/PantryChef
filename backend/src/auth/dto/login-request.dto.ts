import { IsString, Length } from 'class-validator';

/** `LoginRequest` in api/openapi.yaml (additionalProperties: false). */
export class LoginRequestDto {
  @IsString()
  @Length(3, 50)
  username!: string;

  @IsString()
  @Length(8, 128)
  password!: string;
}
