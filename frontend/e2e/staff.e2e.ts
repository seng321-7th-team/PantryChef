import { test, expect } from '@playwright/test';
import { accounts, auth, signIn } from './helpers';
import type { UserPage } from '../src/api/types';

test('AC5 — Manager staff pagination and permission grant/revoke', async ({ page, request }) => {
  const manager = await auth(request, accounts.manager);
  const list = await request.get('/v1/users?size=50', manager);
  expect(list.ok()).toBeTruthy();
  const users = await list.json() as UserPage;
  const target = users.items.find(u => u.username === accounts.secondWaiter)!;
  expect(users.page.totalItems).toBe(31);
  const read = async () => (await (await request.get(`/v1/users/${target.id}`, manager)).json());
  try {
    await signIn(page, accounts.manager, 'manager/staff');
    const region = page.getByRole('region', { name: 'Staff accounts' });
    await expect(region.getByRole('rowheader')).toHaveCount(20);
    await region.getByRole('button', { name: 'Next' }).click();
    await expect(region.getByRole('rowheader')).toHaveCount(11);
    await page.getByLabel('Role').selectOption('WAITER');
    await page.getByLabel('Account status').selectOption('active');
    await page.getByRole('button', { name: `Manage account: ${target.fullName}` }).click();
    const dialog = page.getByRole('dialog', { name: target.fullName });
    const permission = dialog.getByRole('switch', { name: 'Allow late cancellation' });
    await expect(permission).not.toBeChecked();
    await permission.focus();
    await permission.press('Space');
    await expect(permission).toBeChecked();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect.poll(async () => (await read()).permissions).toContain('ORDER_LATE_CANCEL');
    await page.getByRole('button', { name: `Manage account: ${target.fullName}` }).click();
    await expect(permission).toBeChecked();
    await permission.focus();
    await permission.press('Space');
    await expect(permission).not.toBeChecked();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect.poll(async () => (await read()).permissions).not.toContain('ORDER_LATE_CANCEL');
  } finally {
    const reset = await request.put(`/v1/users/${target.id}`, { ...manager, data: { active: true, permissions: target.permissions } });
    expect(reset.ok()).toBeTruthy();
  }
});

test('AC5 S02/S03 — deactivate a signed-in Waiter and reactivate through Manager UI', async ({ page, request }) => {
  const manager = await auth(request, accounts.manager);
  const waiter = await auth(request, accounts.secondWaiter);
  const result = await request.get('/v1/users?size=50', manager);
  expect(result.ok()).toBeTruthy();
  const target = (await result.json() as UserPage).items.find(user => user.username === accounts.secondWaiter)!;
  const endpoint = `/v1/users/${target.id}`;
  try {
    expect((await request.get('/v1/auth/me', waiter)).status()).toBe(200);
    await signIn(page, accounts.manager, 'manager/staff');
    await page.getByLabel('Role').selectOption('WAITER');
    await page.getByLabel('Account status').selectOption('active');
    await page.getByRole('button', { name: `Manage account: ${target.fullName}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Deactivate account' }).click();
    await dialog.getByRole('button', { name: 'Deactivate', exact: true }).click();
    await expect.poll(async () => (await request.get('/v1/auth/me', waiter)).status()).toBe(401);
    await page.getByLabel('Account status').selectOption('inactive');
    await page.getByRole('button', { name: `Manage account: ${target.fullName}` }).click();
    await dialog.getByRole('button', { name: 'Activate account' }).click();
    await expect.poll(async () => (await (await request.get(endpoint, manager)).json()).active).toBe(true);
    await auth(request, accounts.secondWaiter);
  } finally {
    const reset = await request.put(endpoint, { ...manager, data: { active: true, permissions: target.permissions } });
    expect(reset.ok()).toBeTruthy();
  }
});
