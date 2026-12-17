import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { Permission, User } from '../../api/types';
import type { FormNotice } from './ingredientForm';

export interface StaffFormValues {
  active: boolean;
  allowLateCancel: boolean;
}

export interface StaffUpdateInput {
  active?: boolean;
  permissions?: Permission[];
}

export type StaffField = 'active' | 'permissions';
export type StaffFieldErrors = Partial<Record<StaffField, string>>;

type StaffActor = Pick<User, 'id' | 'role'>;

export interface StaffFailure {
  fields: StaffFieldErrors;
  notice?: FormNotice;
  reload: boolean;
}

export function staffFormValues(user: User): StaffFormValues {
  return {
    active: user.active,
    allowLateCancel: user.permissions.includes('ORDER_LATE_CANCEL'),
  };
}

export function validateStaffForm(
  actor: StaffActor,
  target: User,
  values: StaffFormValues,
): StaffFieldErrors {
  const errors: StaffFieldErrors = {};

  if (actor.role !== 'MANAGER') {
    errors.active = 'Only Managers can update staff accounts.';
    return errors;
  }

  if (actor.id === target.id && target.active && !values.active) {
    errors.active = 'You cannot deactivate your own account.';
  }

  if (target.role !== 'WAITER' && values.allowLateCancel) {
    errors.permissions = 'Late cancellation permission is available only to Waiters.';
  }

  return errors;
}

/**
 * Construct only changed fields allowed by API 0.5.0.
 * Never include role, name, password or other account data.
 * The server remains authoritative for authorization and
 * concurrent last-active-Manager protection.
 */
export function buildStaffUpdate(
  actor: StaffActor,
  target: User,
  values: StaffFormValues,
): { ok: true; body: StaffUpdateInput } |
   { ok: false; errors: StaffFieldErrors; unchanged: boolean } {
  const errors = validateStaffForm(actor, target, values);

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, unchanged: false };
  }

  const original = staffFormValues(target);
  const body: StaffUpdateInput = {};

  if (values.active !== original.active) {
    body.active = values.active;
  }

  if (
    target.role === 'WAITER' &&
    values.allowLateCancel !== original.allowLateCancel
  ) {
    body.permissions = values.allowLateCancel
      ? ['ORDER_LATE_CANCEL']
      : [];
  }

  if (Object.keys(body).length === 0) {
    return { ok: false, errors: {}, unchanged: true };
  }

  return { ok: true, body };
}

export function describeStaffFailure(error: unknown): StaffFailure {
  if (isUncertainOutcome(error)) {
    return {
      fields: {},
      reload: true,
      notice: {
        title: 'The staff changes may have been saved.',
        detail: 'Check the current account details before trying again.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }

  if (!(error instanceof ApiProblemError)) {
    return {
      fields: {},
      reload: true,
      notice: {
        title: 'The staff update could not be confirmed.',
        detail: 'Reload the account details before trying again.',
      },
    };
  }

  if (error.code === 'CANNOT_DEACTIVATE_SELF') {
    return {
      fields: { active: 'You cannot deactivate your own account.' },
      reload: false,
    };
  }

  if (error.code === 'LAST_ACTIVE_MANAGER') {
    return {
      fields: { active: 'At least one Manager must remain active.' },
      reload: true,
    };
  }

  const fields: StaffFieldErrors = {};
  const unmatched: string[] = [];

  for (const fieldError of error.problem?.errors ?? []) {
    if (fieldError.field === 'active' || fieldError.field === 'permissions') {
      fields[fieldError.field] ??= fieldError.message;
    } else {
      unmatched.push(`${fieldError.field}: ${fieldError.message}`);
    }
  }

  if (Object.keys(fields).length > 0 && unmatched.length === 0) {
    return { fields, reload: false };
  }

  return {
    fields,
    reload: error.status === 404,
    notice: {
      title: 'The staff changes were not saved.',
      detail: unmatched.length > 0
        ? unmatched.join(' ')
        : (error.problem?.detail ?? error.message),
      code: error.code,
    },
  };
}
