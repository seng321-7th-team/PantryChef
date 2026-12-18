import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { User, UserPage, UserUpdate } from '../../api/types';
import type { ListUsersQuery, UsersService } from '../../api/usersService';
import { StaffPage } from './StaffPage';

// The staff screen with a scripted UsersService: each request waits until the test answers it.
// No HTTP client or API is involved.

interface Pending<Q, T> {
  query: Q;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

const account = (id: number, fullName: string, role: User['role'], overrides: Partial<User> = {}): User => ({
  id: `00000000-0000-4000-8000-00000000040${id}`,
  username: fullName.toLowerCase().replace(' ', '.'),
  fullName,
  role,
  permissions: [],
  active: true,
  createdAt: '2026-12-01T09:00:00Z',
  ...overrides,
});
const boss = account(1, 'Mina Boss', 'MANAGER');
const waiter = account(2, 'Deniz Yilmaz', 'WAITER');
const chef = account(3, 'Ali Chef', 'CHEF', { active: false });
const everyone = [boss, waiter, chef];

const pageOf = (items: User[], number = 1, totalItems = items.length): UserPage => ({
  items,
  page: { number, size: 20, totalItems, totalPages: Math.ceil(totalItems / 20) },
});
const problem = (status: number, code: string, errors?: Array<{ field: string; message: string }>) =>
  new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...(errors ? { errors } : {}) });

async function answer<T>(pending: { resolve: (value: T) => void }, value: T) {
  await act(async () => pending.resolve(value));
}

async function fail(pending: { reject: (error: unknown) => void }, error: unknown) {
  await act(async () => pending.reject(error));
}

function scripted() {
  const lists: Array<Pending<ListUsersQuery, UserPage>> = [];
  const reads: Array<Pending<string, User>> = [];
  const updates: Array<Pending<{ id: string; update: UserUpdate }, User>> = [];
  const service: UsersService = {
    listUsers: (query) => new Promise((resolve, reject) => lists.push({ query, resolve, reject })),
    getUser: (id) => new Promise((resolve, reject) => reads.push({ query: id, resolve, reject })),
    updateUser: (id, update) => new Promise((resolve, reject) => updates.push({ query: { id, update }, resolve, reject })),
  };
  return { service, lists, reads, updates };
}

async function open(items: User[] = everyone, totalItems = items.length) {
  const setup = scripted();
  const user = userEvent.setup();
  render(<StaffPage service={setup.service} currentUserId={boss.id} />);
  await answer(setup.lists[0]!, pageOf(items, 1, totalItems));
  return { ...setup, user };
}

async function manage(target: User) {
  const setup = await open();
  await setup.user.click(screen.getByRole('button', { name: `Manage account: ${target.fullName}` }));
  const dialog = screen.getByRole('dialog', { name: target.fullName });
  await answer(setup.reads[0]!, target);
  return { ...setup, dialog };
}

const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;

describe('StaffPage list', () => {
  it('loads, then shows each account with its role, status and late-cancel access', async () => {
    const setup = scripted();
    render(<StaffPage service={setup.service} currentUserId={boss.id} />);
    expect(screen.getByText('Loading staff accounts…')).toBeInTheDocument();
    expect(setup.lists[0]!.query).toEqual({ page: 1, size: 20 });

    await answer(setup.lists[0]!, pageOf(everyone));
    expect(row('Mina Boss')).toHaveTextContent('Always');
    expect(row('Deniz Yilmaz')).toHaveTextContent('Off');
    expect(row('Ali Chef')).toHaveTextContent('Inactive');
    expect(screen.queryByRole('button', { name: /create|add|delete/i })).toBeNull();
  });

  it('asks the API for the chosen role and status', async () => {
    const { user, lists } = await open();
    await user.selectOptions(screen.getByLabelText('Role'), 'WAITER');
    expect(lists[1]!.query).toEqual({ page: 1, size: 20, role: 'WAITER' });
    await user.selectOptions(screen.getByLabelText('Account status'), 'inactive');
    expect(lists[2]!.query).toEqual({ page: 1, size: 20, role: 'WAITER', active: false });
    await answer(lists[2]!, pageOf([]));
    expect(screen.getByText('No staff accounts match these filters.')).toBeInTheDocument();
  });

  it('pages through the accounts', async () => {
    const { user, lists } = await open(everyone, 45);
    expect(screen.getByText('Page 1 of 3 · 45 accounts')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(lists[1]!.query).toEqual({ page: 2, size: 20 });
  });

  it('shows a load error with Retry, and none after 403', async () => {
    const setup = scripted();
    const user = userEvent.setup();
    render(<StaffPage service={setup.service} currentUserId={boss.id} />);
    await fail(setup.lists[0]!, new NetworkError());
    expect(screen.getByRole('alert')).toHaveTextContent("Staff accounts couldn't be loaded.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await fail(setup.lists[1]!, problem(403, 'FORBIDDEN'));
    expect(screen.getByRole('alert')).toHaveTextContent("You don't have access to staff accounts.");
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});

describe('StaffPage account', () => {
  it('reads GET /users/{userId} and offers no action until it has answered', async () => {
    const { user, reads } = await open();
    await user.click(screen.getByRole('button', { name: 'Manage account: Deniz Yilmaz' }));
    const dialog = screen.getByRole('dialog', { name: 'Deniz Yilmaz' });
    expect(reads[0]!.query).toBe(waiter.id);
    expect(within(dialog).getByText('Loading the account…')).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: /activate/i })).toBeNull();
  });

  it('saves the late-cancel permission of a waiter only after Save, then reloads the list', async () => {
    const { user, dialog, updates, lists } = await manage(waiter);
    const toggle = within(dialog).getByRole('switch', { name: 'Allow late cancellation' });
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();

    await user.click(toggle);
    expect(within(dialog).getByText('Unsaved change to late cancellation.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Undo' }));
    expect(toggle).not.toBeChecked();
    expect(updates).toHaveLength(0);

    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await user.click(within(dialog).getByRole('button', { name: 'Saving…' }));
    expect(updates).toHaveLength(1);
    expect(updates[0]!.query).toEqual({ id: waiter.id, update: { permissions: ['ORDER_LATE_CANCEL'] } });

    await answer(updates[0]!, { ...waiter, permissions: ['ORDER_LATE_CANCEL'] });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Changes to Deniz Yilmaz saved.')).toBeInTheDocument();
    expect(lists).toHaveLength(2);
  });

  it('offers late cancellation to waiters only', async () => {
    const { dialog } = await manage(chef);
    expect(within(dialog).queryByRole('switch')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Activate account' })).toBeEnabled();
  });

  it('deactivates only after the confirmation', async () => {
    const { user, dialog, updates } = await manage(waiter);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));
    expect(updates).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(updates[0]!.query).toEqual({ id: waiter.id, update: { active: false } });
    await answer(updates[0]!, { ...waiter, active: false });
    expect(screen.getByText('Deniz Yilmaz deactivated.')).toBeInTheDocument();
  });

  it('activates an inactive account', async () => {
    const { user, dialog, updates } = await manage(chef);
    await user.click(within(dialog).getByRole('button', { name: 'Activate account' }));
    expect(updates[0]!.query).toEqual({ id: chef.id, update: { active: true } });
    await answer(updates[0]!, { ...chef, active: true });
    expect(screen.getByText('Ali Chef activated.')).toBeInTheDocument();
  });

  it('moves focus to the heading when the saved row leaves the list', async () => {
    const { user, dialog, updates, lists } = await manage(chef);
    await user.click(within(dialog).getByRole('button', { name: 'Activate account' }));
    await answer(updates[0]!, { ...chef, active: true });
    await act(async () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
    await answer(lists[1]!, pageOf([boss, waiter]));
    expect(screen.getByRole('heading', { level: 1, name: 'Staff permissions' })).toHaveFocus();
  });

  it("does not let managers deactivate their own account", async () => {
    const { dialog } = await manage(boss);
    expect(within(dialog).getByRole('button', { name: 'Deactivate account' })).toBeDisabled();
    expect(within(dialog).getByText("You cannot deactivate your own account.")).toBeInTheDocument();
  });

  it.each([
    [problem(409, 'CANNOT_DEACTIVATE_SELF'), "You cannot deactivate your own account.", 1],
    [problem(409, 'LAST_ACTIVE_MANAGER'), 'At least one Manager must remain active.', 2],
    [problem(403, 'FORBIDDEN'), 'Only a manager can change staff accounts.', 1],
    [problem(404, 'RESOURCE_NOT_FOUND'), 'This account no longer exists.', 2],
    [problem(422, 'VALIDATION_FAILED', [{ field: 'active', message: 'active must be a boolean' }]), 'active must be a boolean', 1],
    [new NetworkError(), 'The change may have been saved.', 2],
    [problem(503, 'SERVICE_UNAVAILABLE'), 'The change may have been saved.', 2],
  ])('keeps the dialog open and explains %s', async (error, text, reads_) => {
    const { user, dialog, updates, reads, lists } = await manage(waiter);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await fail(updates[0]!, error);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(text);
    // The account and the list are read again when the shown values may be out of date.
    expect(reads).toHaveLength(reads_);
    expect(lists).toHaveLength(reads_);
  });

  it('keeps the chosen value and marks the toggle when the server rejects the permission', async () => {
    const { user, dialog, updates, reads } = await manage(waiter);
    const toggle = within(dialog).getByRole('switch');
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const message = 'ORDER_LATE_CANCEL can only be given to a WAITER.';
    await fail(updates[0]!, problem(422, 'VALIDATION_FAILED', [{ field: 'permissions', message }]));
    expect(toggle).toBeChecked();
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-invalid', 'true');
    expect(toggle).toHaveAccessibleDescription(new RegExp(message));
    expect(reads).toHaveLength(1);
    await user.click(toggle);
    expect(toggle).not.toHaveAttribute('aria-invalid');
  });

  it('sends nothing for a stored permission the role cannot have, and says why', async () => {
    const { user, dialog, updates } = await manage({ ...chef, active: true, permissions: ['ORDER_LATE_CANCEL'] });
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(updates).toHaveLength(0);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Late cancellation permission is available only to Waiters.',
    );
  });

  it('shows a failed account read with Retry', async () => {
    const { user, reads } = await open();
    await user.click(screen.getByRole('button', { name: 'Manage account: Deniz Yilmaz' }));
    await fail(reads[0]!, new NetworkError());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent("The account couldn't be loaded.");
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await answer(reads[1]!, waiter);
    expect(within(dialog).getByRole('switch')).toBeInTheDocument();
  });

  it('closes without a request', async () => {
    const { user, dialog, updates } = await manage(waiter);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(updates).toHaveLength(0);
  });
});
