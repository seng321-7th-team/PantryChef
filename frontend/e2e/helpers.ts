import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { InventoryItem, InventoryItemPage, Order, OrderPage, OrderStatusUpdate, TokenResponse } from '../src/api/types';
import { randomUUID } from 'node:crypto';

export const accounts = {
  waiter: 'demo_waiter', secondWaiter: 's4_staff_active_waiter', lateWaiter: 'demo_waiter_late_cancel',
  chef: 'demo_chef', manager: 'demo_manager', inactive: 's4_staff_inactive_waiter',
};
export function password() {
  const value = process.env.E2E_DEMO_PASSWORD;
  if (!value) throw new Error('E2E_DEMO_PASSWORD must be provided for the isolated real stack');
  return value;
}
export async function signIn(page: Page, username: string, path: string) {
  const origin = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:18081';
  await page.goto(new URL('/', origin).toString());
  expect(await page.evaluate(() => window.isSecureContext), 'Browser requires a secure context for application Idempotency-Key generation').toBe(true);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await page.waitForURL(/#\/(?:waiter|chef|manager)\//);
  await page.goto(new URL(`/#/${path}`, origin).toString());
}
export async function auth(request: APIRequestContext, username: string) {
  const response = await request.post('/v1/auth/login', { data: { username, password: password() } });
  expect(response.status(), `login ${username}`).toBe(200);
  const token = await response.json() as TokenResponse;
  return { headers: { Authorization: `Bearer ${token.accessToken}` } };
}
export async function inventory(request: APIRequestContext, name = 'Tomato') {
  const manager = await auth(request, accounts.manager);
  const response = await request.get('/v1/inventory?size=50', manager);
  expect(response.ok()).toBeTruthy();
  const first = await response.json() as InventoryItemPage;
  const items = first.items.slice();
  for (let i = 2; i <= first.page.totalPages; i++) {
    const next = await request.get(`/v1/inventory?size=50&page=${i}`, manager);
    expect(next.ok()).toBeTruthy();
    items.push(...(await next.json() as InventoryItemPage).items);
  }
  const item = items.find(row => row.ingredientName === name);
  expect(item, name).toBeDefined();
  return item as InventoryItem;
}
export async function adjust(request: APIRequestContext, item: InventoryItem, target: number) {
  if (item.onHand === target) return;
  const manager = await auth(request, accounts.manager);
  const response = await request.post('/v1/inventory/adjustments', { ...manager, data: {
    ingredientId: item.ingredientId, quantityDelta: target - item.onHand, reason: 'PHYSICAL_COUNT_CORRECTION', note: 'Isolated E2E fixture adjustment',
  } });
  expect(response.status()).toBe(201);
}
export function tableLabel() { return `QA-${randomUUID().slice(0, 8)}`; }
export async function draft(page: Page, table: string) {
  await page.getByRole('button', { name: 'Add Tomato Soup' }).click();
  await page.getByRole('complementary', { name: 'Current order' }).getByRole('textbox', { name: /Table/ }).fill(table);
}
export async function submit(page: Page, table: string) {
  await draft(page, table);
  const result = page.waitForResponse(r => new URL(r.url()).pathname === '/v1/orders' && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send to kitchen' }).click();
  return result;
}
export async function orderByTable(request: APIRequestContext, table: string) {
  const manager = await auth(request, accounts.manager);
  const response = await request.get('/v1/orders?size=50', manager);
  expect(response.ok()).toBeTruthy();
  const data = await response.json() as OrderPage;
  const orders = [...data.items];
  for (let i = 2; i <= data.page.totalPages; i++) {
    const next = await request.get(`/v1/orders?size=50&page=${i}`, manager);
    expect(next.ok()).toBeTruthy();
    orders.push(...(await next.json() as OrderPage).items);
  }
  return orders.filter(order => order.tableLabel === table);
}
export async function transition(request: APIRequestContext, order: Order, username: string, status: OrderStatusUpdate['status'], reason?: string) {
  const actor = await auth(request, username);
  return request.patch(`/v1/orders/${order.id}/status`, { headers: { ...actor.headers, 'Idempotency-Key': randomUUID() }, data: { status, ...(reason ? { reason } : {}) } });
}
export async function cancelPending(request: APIRequestContext, table: string) {
  for (const order of await orderByTable(request, table)) {
    if (order.status === 'PENDING') expect((await transition(request, order, accounts.manager, 'CANCELLED')).ok()).toBeTruthy();
  }
}
