import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { UserProfile } from '../users/users.service';
import { AuthService, type TokenResponse } from './auth.service';
import type { AuthenticatedUser } from './authenticated-user';
import { CurrentUser, Public } from './decorators';
import { LoginRequestDto } from './dto/login-request.dto';

/** Tag `Auth` in api/openapi.yaml. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** POST /v1/auth/login (operationId login). */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  login(@Body() body: LoginRequestDto): Promise<TokenResponse> {
    return this.auth.login(body.username, body.password);
  }

  /** GET /v1/auth/me (operationId getCurrentUser). */
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthenticatedUser): Promise<UserProfile> {
    return this.auth.currentUser(user);
  }
}
