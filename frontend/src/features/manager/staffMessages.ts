/**
 * Every form and error text of the staff screen, in one place so the S4-03 form rules (#269) can be
 * applied here without touching the screen.
 */
import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { Role, User, UserUpdate } from '../../api/types';

export const ROLE_LABELS: Record<Role, string> = { MANAGER: 'Manager', WAITER: 'Waiter', CHEF: 'Chef' };

export const STAFF_TEXT = {
  lateCancelLabel: 'Allow late cancellation',
  lateCancelHint: 'Allows this waiter to cancel Preparing or Ready orders. A cancellation reason is still required.',
  managerLateCancel: 'Managers can always cancel Preparing and Ready orders.',
  unsaved: 'Unsaved change to late cancellation.',
  ownAccount: "You can't deactivate your own account.",
  deactivateConfirm: (name: string) =>
    `${name} can't sign in or use the app until the account is activated again. Their orders and history are kept.`,
  saved: (name: string) => `Changes to ${name} saved.`,
  deactivated: (name: string) => `${name} deactivated.`,
  reactivated: (name: string) => `${name} activated.`,
} as const;

export interface StaffNotice {
  title: string;
  detail: string;
  code?: string | undefined;
}

export interface StaffFailure {
  notice: StaffNotice;
  /** Read the account and the list again: the shown values may be out of date. */
  reread: boolean;
}

/** Text for a failed `PUT /users/{userId}`. */
export function describeStaffFailure(error: unknown, user: User, update: UserUpdate): StaffFailure {
  const what = update.active === undefined ? 'The permission' : 'The account status';
  if (isUncertainOutcome(error)) {
    return {
      notice: {
        title: 'The change may have been saved.',
        detail: 'The account is being read again; check it before you try again.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
      reread: true,
    };
  }
  if (!(error instanceof ApiProblemError)) {
    return { notice: { title: `${what} was not changed.`, detail: 'Something went wrong.' }, reread: false };
  }
  const { code, status, problem } = error;
  const notice = (title: string, detail: string): StaffNotice => ({ title, detail, code });
  if (status === 401) return { notice: notice('Your session has ended.', 'Sign in again to make this change.'), reread: false };
  if (status === 403) return { notice: notice(`${what} was not changed.`, 'Only a manager can change staff accounts.'), reread: false };
  if (status === 404) return { notice: notice('This account no longer exists.', 'The list is being loaded again.'), reread: true };
  if (code === 'CANNOT_DEACTIVATE_SELF') {
    return { notice: notice(`${user.fullName} was not deactivated.`, STAFF_TEXT.ownAccount), reread: false };
  }
  if (code === 'LAST_ACTIVE_MANAGER') {
    return {
      notice: notice(`${user.fullName} was not deactivated.`, 'At least one manager account has to stay active.'),
      reread: true,
    };
  }
  const fieldMessages = problem?.errors?.map((item) => item.message).join(' ');
  return {
    notice: notice(`${what} was not changed.`, fieldMessages || problem?.detail || `The server answered with ${status}.`),
    reread: status === 409 || status === 422,
  };
}
