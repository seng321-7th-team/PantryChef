import { describe, expect, it } from 'vitest';
import {
  ApiProblemError,
  NetworkError,
  UnexpectedResponseError,
} from '../../api/errors';
import type { Problem, User } from '../../api/types';
import {
  buildStaffUpdate,
  describeStaffFailure,
  staffFormValues,
} from './staffForm';

const manager: User = {
  id: 'manager-1',
  username: 'manager',
  fullName: 'Test Manager',
  role: 'MANAGER',
  permissions: [],
  active: true,
  createdAt: '2026-12-17T00:00:00Z',
};

const waiter: User = {
  ...manager,
  id: 'waiter-1',
  username: 'waiter',
  fullName: 'Test Waiter',
  role: 'WAITER',
};

function problem(status: number, code: string, extra: Partial<Problem> = {}) {
  return new ApiProblemError(status, {
    type: 'about:blank',
    title: 'Request failed',
    status,
    code,
    ...extra,
  });
}

describe('staffFormValues', () => {
  it('reads the current account state', () => {
    expect(staffFormValues(waiter)).toEqual({
      active: true,
      allowLateCancel: false,
    });
  });

  it('reads an existing permission', () => {
    expect(staffFormValues({
      ...waiter,
      permissions: ['ORDER_LATE_CANCEL'],
    }).allowLateCancel).toBe(true);
  });
});

describe('buildStaffUpdate', () => {
  it('builds a deactivation payload', () => {
    expect(buildStaffUpdate(manager, waiter, {
      active: false,
      allowLateCancel: false,
    })).toEqual({ ok: true, body: { active: false } });
  });

  it('builds a reactivation payload', () => {
    expect(buildStaffUpdate(manager, { ...waiter, active: false }, {
      active: true,
      allowLateCancel: false,
    })).toEqual({ ok: true, body: { active: true } });
  });

  it('grants late cancellation permission', () => {
    expect(buildStaffUpdate(manager, waiter, {
      active: true,
      allowLateCancel: true,
    })).toEqual({
      ok: true,
      body: { permissions: ['ORDER_LATE_CANCEL'] },
    });
  });

  it('revokes permission with an empty replacement list', () => {
    expect(buildStaffUpdate(
      manager,
      { ...waiter, permissions: ['ORDER_LATE_CANCEL'] },
      { active: true, allowLateCancel: false },
    )).toEqual({ ok: true, body: { permissions: [] } });
  });

  it('includes both changed fields and no unrelated properties', () => {
    expect(buildStaffUpdate(manager, waiter, {
      active: false,
      allowLateCancel: true,
    })).toEqual({
      ok: true,
      body: {
        active: false,
        permissions: ['ORDER_LATE_CANCEL'],
      },
    });
  });

  it('does not build a request for unchanged values', () => {
    expect(buildStaffUpdate(manager, waiter, staffFormValues(waiter)))
      .toEqual({ ok: false, errors: {}, unchanged: true });
  });

  it('rejects self-deactivation', () => {
    expect(buildStaffUpdate(manager, manager, {
      active: false,
      allowLateCancel: false,
    })).toEqual({
      ok: false,
      errors: { active: 'You cannot deactivate your own account.' },
      unchanged: false,
    });
  });

  it.each(['WAITER', 'CHEF'] as const)(
    'rejects staff updates by %s',
    (role) => {
      const result = buildStaffUpdate({ ...manager, role }, waiter, {
        active: false,
        allowLateCancel: false,
      });

      expect(result.ok).toBe(false);
    },
  );

  it.each(['CHEF', 'MANAGER'] as const)(
    'rejects granting permission to %s',
    (role) => {
      const result = buildStaffUpdate(manager, { ...waiter, role }, {
        active: true,
        allowLateCancel: true,
      });

      expect(result.ok).toBe(false);
    },
  );

  it('leaves last-active-Manager enforcement to the server', () => {
    expect(buildStaffUpdate(manager, {
      ...manager,
      id: 'manager-2',
    }, {
      active: false,
      allowLateCancel: false,
    })).toEqual({
      ok: true,
      body: { active: false },
    });
  });
});

describe('describeStaffFailure', () => {
  it('maps the self-deactivation conflict to active', () => {
    expect(describeStaffFailure(
      problem(409, 'CANNOT_DEACTIVATE_SELF'),
    )).toEqual({
      fields: { active: 'You cannot deactivate your own account.' },
      reload: false,
    });
  });

  it('maps the last-active-Manager conflict and requests reload', () => {
    expect(describeStaffFailure(
      problem(409, 'LAST_ACTIVE_MANAGER'),
    )).toEqual({
      fields: { active: 'At least one Manager must remain active.' },
      reload: true,
    });
  });

  it('maps validation errors to the correct form fields', () => {
    expect(describeStaffFailure(problem(422, 'VALIDATION_FAILED', {
      errors: [
        { field: 'active', message: 'Invalid status' },
        { field: 'permissions', message: 'Invalid permission' },
      ],
    }))).toEqual({
      fields: {
        active: 'Invalid status',
        permissions: 'Invalid permission',
      },
      reload: false,
    });
  });

  it('preserves unmatched validation errors as a form notice', () => {
    const result = describeStaffFailure(problem(422, 'VALIDATION_FAILED', {
      errors: [{ field: 'role', message: 'Unexpected field' }],
    }));

    expect(result.notice?.detail).toContain('Unexpected field');
  });

  it.each([401, 403, 404])(
    'preserves the rejection status %s',
    (status) => {
      const result = describeStaffFailure(
        problem(status, 'REQUEST_REJECTED'),
      );

      expect(result.notice?.title).toBe('The staff changes were not saved.');
      expect(result.reload).toBe(status === 404);
    },
  );

  it.each([
    new NetworkError(),
    problem(503, 'SERVICE_UNAVAILABLE'),
    new UnexpectedResponseError(200, 'Invalid response'),
  ])('does not assume success for an uncertain outcome', (error) => {
    const result = describeStaffFailure(error);

    expect(result.reload).toBe(true);
    expect(result.notice?.title).toContain('may have been saved');
  });
});
