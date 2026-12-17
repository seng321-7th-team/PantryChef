/**
 * The texts of the staff screen. The rules and the field messages shared by staff forms come from
 * staffForm.ts (S4-03); this adds what is specific to the screen.
 */
import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { Role, User, UserUpdate } from '../../api/types';
import type { FormNotice } from './ingredientForm';
import { describeStaffFailure as describeSharedFailure } from './staffForm';

export const ROLE_LABELS: Record<Role, string> = { MANAGER: 'Manager', WAITER: 'Waiter', CHEF: 'Chef' };

export const STAFF_TEXT = {
  lateCancelLabel: 'Allow late cancellation',
  lateCancelHint: 'Allows this waiter to cancel Preparing or Ready orders. A cancellation reason is still required.',
  managerLateCancel: 'Managers can always cancel Preparing and Ready orders.',
  unsaved: 'Unsaved change to late cancellation.',
  ownAccount: 'You cannot deactivate your own account.',
  deactivateConfirm: (name: string) =>
    `${name} can't sign in or use the app until the account is activated again. Their orders and history are kept.`,
  saved: (name: string) => `Changes to ${name} saved.`,
  deactivated: (name: string) => `${name} deactivated.`,
  reactivated: (name: string) => `${name} activated.`,
} as const;

export type StaffNotice = FormNotice;

export interface StaffFailure {
  notice: StaffNotice;
  /** Read the account and the list again: the shown values may be out of date. */
  reread: boolean;
  /** The server's message for the late-cancel toggle. */
  permissionError?: string | undefined;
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
  const shared = describeSharedFailure(error);
  const detail = [...Object.values(shared.fields), shared.notice?.detail].filter(Boolean).join(' ');
  const title =
    code === 'CANNOT_DEACTIVATE_SELF' || code === 'LAST_ACTIVE_MANAGER'
      ? `${user.fullName} was not deactivated.`
      : `${what} was not changed.`;
  return {
    notice: notice(title, detail || problem?.detail || `The server answered with ${status}.`),
    reread: shared.reload,
    permissionError: shared.fields.permissions,
  };
}
