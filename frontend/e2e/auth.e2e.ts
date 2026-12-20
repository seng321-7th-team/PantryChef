import { test, expect } from '@playwright/test';
import { accounts, auth, password, signIn } from './helpers';

test('AC1/AC5 — real health, role authentication and restricted staff access', async ({ page, request }) => {
  const health = await request.get('/v1/health');
  expect(health.ok()).toBeTruthy();
  expect(await health.json()).toMatchObject({ status: 'UP', database: 'UP' });
  expect((await request.get('/v1/users')).status()).toBe(401);
  expect((await request.post('/v1/auth/login', { data: { username: accounts.inactive, password: password() } })).status()).toBe(401);
  for (const user of [accounts.waiter, accounts.chef]) {
    expect((await request.get('/v1/users', await auth(request, user))).status()).toBe(403);
  }
  await signIn(page, accounts.waiter, 'manager/staff');
  await expect(page.getByText("This screen isn't available for your role.")).toBeVisible();
});
