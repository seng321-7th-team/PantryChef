import { test, expect } from '@playwright/test';
import { accounts, cancelPending, signIn, submit, tableLabel } from './helpers';
import type { Order } from '../src/api/types';

for (const fakeClock of [true, false]) {
  test(`AC2 — kitchen ${fakeClock ? 'deterministic' : 'real 20-second'} polling`, async ({ page, browser, request }) => {
    test.setTimeout(90_000);
    const table = tableLabel(); const waiter = await browser.newPage();
    try {
      if (fakeClock) await page.clock.install();
      await signIn(page, accounts.chef, 'chef/kitchen');
      await expect(page.getByRole('region', { name: 'Pending' })).toBeVisible();
      await signIn(waiter, accounts.waiter, 'waiter/new-order');
      const created = await submit(waiter, table); expect(created.status()).toBe(201);
      const order = await created.json() as Order;
      const isOrdersRead = (url: string, method: string) => {
        const parsed = new URL(url);
        return parsed.pathname === '/v1/orders' && parsed.searchParams.get('status') === 'PENDING' && method === 'GET';
      };
      const firstPoll = page.waitForResponse(r => isOrdersRead(r.url(), r.request().method()));
      if (fakeClock) await page.clock.runFor(20_000);
      await (await firstPoll).finished();
      const started = performance.now();
      const nextPoll = page.waitForResponse(r => isOrdersRead(r.url(), r.request().method()));
      if (fakeClock) await page.clock.runFor(21_000);
      await nextPoll;
      if (!fakeClock) {
        expect(performance.now() - started).toBeGreaterThanOrEqual(19_000);
        expect(performance.now() - started).toBeLessThan(26_000);
      }
      await expect(page.getByRole('button', { name: `Start preparing order #${order.orderNumber}` })).toBeVisible();
    } finally { await waiter.close(); await cancelPending(request, table); }
  });
}
