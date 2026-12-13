import { randomBytes } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { EnvironmentVariables } from '../config/environment';
import { UsersService, type UserProfile } from '../users/users.service';
import { invalidCredentials, unauthenticated } from './auth-problems';
import type { AuthenticatedUser } from './authenticated-user';
import { JWT_ALGORITHM } from './jwt-options';
import { hashPassword, verifyPassword } from './password-hash';

/** `TokenResponse` in api/openapi.yaml. */
export interface TokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserProfile;
}

let dummyPasswordHash: Promise<string> | undefined;

/**
 * A hash of a random password with the default parameters, made once per process.
 * An unknown username is checked against it, so it costs the same scrypt work as
 * a wrong password and response times do not reveal which usernames exist.
 */
function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword(randomBytes(32).toString('base64url'));
  return dummyPasswordHash;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly expiresIn: number;

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.expiresIn = config.get('JWT_EXPIRES_IN_SECONDS', { infer: true });
  }

  onModuleInit(): void {
    // Start hashing now, so the first unknown-user login does not pay for it.
    void getDummyPasswordHash();
  }

  /**
   * POST /auth/login. A wrong password, an unknown username and an inactive account
   * all end in the same `401 INVALID_CREDENTIALS`, after the same password check.
   * The username is matched exactly (no trimming or case folding).
   */
  async login(username: string, password: string): Promise<TokenResponse> {
    const account = await this.users.findByUsername(username);
    const storedHash = account?.passwordHash ?? (await getDummyPasswordHash());
    const passwordMatches = await verifyPassword(password, storedHash);
    if (account === undefined || !passwordMatches || !account.profile.active) {
      throw invalidCredentials();
    }

    const user = account.profile;
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, role: user.role, permissions: user.permissions },
      { algorithm: JWT_ALGORITHM, expiresIn: this.expiresIn },
    );
    return { accessToken, tokenType: 'Bearer', expiresIn: this.expiresIn, user };
  }

  /** GET /auth/me: the current profile from the database, not from the token. */
  async currentUser(caller: AuthenticatedUser): Promise<UserProfile> {
    const profile = await this.users.findProfileById(caller.id);
    if (profile === undefined || !profile.active) {
      throw unauthenticated();
    }
    return profile;
  }
}
