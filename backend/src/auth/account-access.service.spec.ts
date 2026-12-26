import type { AccountAccess, UsersService } from '../users/users.service';
import { AccountAccessService } from './account-access.service';
import type { AuthenticatedUser } from './authenticated-user';

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';

/** What the token says: a waiter who may late-cancel. */
const VERIFIED: AuthenticatedUser = { id: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] };

function serviceWith(account: AccountAccess | undefined) {
  const findAccessById = jest.fn<Promise<AccountAccess | undefined>, [string]>().mockResolvedValue(account);
  const service = new AccountAccessService({ findAccessById } as unknown as UsersService);
  return { service, findAccessById };
}

describe('AccountAccessService', () => {
  it('reads the account by the token subject only', async () => {
    const { service, findAccessById } = serviceWith({ id: USER_ID, role: 'WAITER', permissions: [], active: true });

    await service.currentUser(VERIFIED);

    expect(findAccessById).toHaveBeenCalledTimes(1);
    expect(findAccessById).toHaveBeenCalledWith(USER_ID);
  });

  it('returns the role and permissions stored in the database, not those of the token', async () => {
    const { service } = serviceWith({ id: USER_ID, role: 'WAITER', permissions: [], active: true });

    await expect(service.currentUser(VERIFIED)).resolves.toEqual({ id: USER_ID, role: 'WAITER', permissions: [] });
  });

  it('applies a permission granted after sign-in and a role that differs from the token', async () => {
    const { service } = serviceWith({ id: USER_ID, role: 'CHEF', permissions: ['ORDER_LATE_CANCEL'], active: true });

    await expect(service.currentUser({ ...VERIFIED, permissions: [] })).resolves.toEqual({
      id: USER_ID,
      role: 'CHEF',
      permissions: ['ORDER_LATE_CANCEL'],
    });
  });

  it('returns undefined for an inactive account', async () => {
    const { service } = serviceWith({ id: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'], active: false });

    await expect(service.currentUser(VERIFIED)).resolves.toBeUndefined();
  });

  it('returns undefined when no account has the token subject', async () => {
    const { service } = serviceWith(undefined);

    await expect(service.currentUser(VERIFIED)).resolves.toBeUndefined();
  });

  it('lets a database error through', async () => {
    const failure = new Error('database down');
    const findAccessById = jest.fn<Promise<AccountAccess | undefined>, [string]>().mockRejectedValue(failure);
    const service = new AccountAccessService({ findAccessById } as unknown as UsersService);

    await expect(service.currentUser(VERIFIED)).rejects.toBe(failure);
  });
});
