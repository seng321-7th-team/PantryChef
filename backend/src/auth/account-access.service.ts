import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import type { AuthenticatedUser } from './authenticated-user';

/**
 * The per-request account check of ADR-013 (S4-15 decision in #280, implemented in S4-16, #283).
 *
 * JwtAuthGuard calls `currentUser` after the access token is verified. Only the token's subject
 * (`id`) is used: the account is read from the database, and the caller gets the role and
 * permissions stored there now, not those in the token. So a deactivation, or a granted or removed
 * permission, applies from the user's next request, without signing in again. The token format
 * does not change, so existing clients keep working.
 */
@Injectable()
export class AccountAccessService {
  constructor(private readonly users: UsersService) {}

  /**
   * The caller as the database knows it now, or undefined when the account no longer exists or is
   * inactive (the guard answers `401 UNAUTHENTICATED`). A database error is not caught.
   */
  async currentUser(verified: AuthenticatedUser): Promise<AuthenticatedUser | undefined> {
    const account = await this.users.findAccessById(verified.id);
    if (account === undefined || !account.active) {
      return undefined;
    }
    return { id: account.id, role: account.role, permissions: account.permissions };
  }
}
