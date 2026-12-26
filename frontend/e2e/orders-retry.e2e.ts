import { test, expect } from '@playwright/test';
import { accounts, adjust, cancelPending, draft, inventory, orderByTable, signIn, submit, tableLabel, transition } from './helpers';
import type { Order } from '../src/api/types';

test('AC3 — lost real response, same Idempotency-Key, one order', async ({ page, request }) => {
  const table = tableLabel();
  const initial = await inventory(request);
  let firstKey: string | undefined;
  let replayKey: string | undefined;
  try {
    await signIn(page, accounts.waiter, 'waiter/new-order');
    await page.route('**/v1/orders', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      const key = route.request().headers()['idempotency-key'];
      if (!firstKey) {
        firstKey = key;
        const upstream = await route.fetch();
        expect(upstream.status()).toBe(201);
        await route.abort('failed');
      } else {
        replayKey = key;
        await route.continue();
      }
    });
    await draft(page, table);
    await page.getByRole('button', { name: 'Send to kitchen' }).click();
    await expect(page.getByRole('alert')).toContainText("couldn't confirm the order");
    const committed = await orderByTable(request, table);
    expect(committed).toHaveLength(1);
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText(`Order #${committed[0]!.orderNumber} sent to the kitchen`)).toBeVisible();
    expect(firstKey).toBeTruthy(); expect(replayKey).toBe(firstKey);
    expect(await orderByTable(request, table)).toHaveLength(1);
    expect(await inventory(request)).toMatchObject({ reserved: initial.reserved + 300, available: initial.available - 300 });
  } finally { await cancelPending(request, table); }
});

test('AC3 O06 — exact stock, second waiter rejected, pending cancel releases reservation', async ({ page, browser, request }) => {
  const first = tableLabel(); const second = tableLabel();
  const initial = await inventory(request);
  const other = await browser.newPage();
  try {
    expect(initial.reserved).toBe(0);
    await adjust(request, initial, 300);
    await signIn(other, accounts.secondWaiter, 'waiter/new-order');
    await draft(other, second);
    await signIn(page, accounts.waiter, 'waiter/new-order');
    const made = await submit(page, first);
    expect(made.status()).toBe(201);
    const order = await made.json() as Order;
    expect(await inventory(request)).toMatchObject({ onHand: 300, reserved: 300, available: 0 });
    const rejectedResponse = other.waitForResponse(r => new URL(r.url()).pathname === '/v1/orders' && r.request().method() === 'POST');
    await other.getByRole('button', { name: 'Send to kitchen' }).click();
    const rejected = await rejectedResponse;
    expect(rejected.status()).toBe(409);
    await expect(other.getByRole('alert')).toContainText('not enough stock');
    expect(await orderByTable(request, second)).toHaveLength(0);
    await page.goto('/#/waiter/orders');
    await page.getByRole('button', { name: `Cancel order #${order.orderNumber}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
    await expect.poll(async () => (await orderByTable(request, first))[0]?.status).toBe('CANCELLED');
    expect(await inventory(request)).toMatchObject({ onHand: 300, reserved: 0, available: 300 });
  } finally {
    await other.close(); await cancelPending(request, first); await cancelPending(request, second);
    await adjust(request, await inventory(request), initial.onHand);
  }
});

test('AC3 — authorized late cancellation does not restore consumed stock', async ({ page, request }) => {
  const table = tableLabel(); const initial = await inventory(request);
  try {
    await signIn(page, accounts.lateWaiter, 'waiter/new-order');
    const response = await submit(page, table); expect(response.status()).toBe(201);
    const order = await response.json() as Order;
    expect((await transition(request, order, accounts.chef, 'PREPARING')).ok()).toBeTruthy();
    expect((await transition(request, order, accounts.waiter, 'CANCELLED', 'Unauthorized attempt')).status()).toBe(403);
    await page.goto('/#/waiter/orders');
    await page.getByRole('button', { name: `Late cancel order #${order.orderNumber}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Reason (required, 3–500 characters)').fill('Customer left');
    await dialog.getByRole('button', { name: 'Cancel order' }).click();
    await expect.poll(async () => (await orderByTable(request, table))[0]?.status).toBe('CANCELLED');
    expect(await inventory(request)).toMatchObject({ onHand: initial.onHand - 300, reserved: initial.reserved });
  } finally { await cancelPending(request, table); await adjust(request, await inventory(request), initial.onHand); }
});

test('AC3 O02 — insufficient stock without an existing reservation leaves no order', async ({ page, request }) => {
  const table = tableLabel(); const initial = await inventory(request);
  try {
    expect(initial.reserved).toBe(0);
    await signIn(page, accounts.secondWaiter, 'waiter/new-order');
    await draft(page, table);
    await adjust(request, initial, 299);
    const rejectedResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/v1/orders' && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Send to kitchen' }).click();
    const result = await rejectedResponse;
    expect(result.status()).toBe(409);
    expect(await result.json()).toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    await expect(page.getByRole('alert')).toContainText('not enough stock');
    expect(await orderByTable(request, table)).toHaveLength(0);
    expect(await inventory(request)).toMatchObject({ onHand: 299, reserved: 0, available: 299 });
  } finally { await cancelPending(request, table); await adjust(request, await inventory(request), initial.onHand); }
});
