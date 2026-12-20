import { test, expect, type Page } from '@playwright/test';
import { accounts, adjust, cancelPending, inventory, signIn, submit, tableLabel } from './helpers';
import type { InventoryItem, Order } from '../src/api/types';

type StockValues = Pick<InventoryItem, 'onHand' | 'reserved' | 'available'>;

async function expectManagerTomato(page: Page, values: StockValues) {
  // Reload the authoritative inventory view. Tomato is on page two of the clean Final fixture.
  await page.reload();
  const stock = page.getByRole('region', { name: 'Stock', exact: true });
  await stock.getByRole('button', { name: 'Next' }).click();
  const row = stock.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Tomato', exact: true }) });
  await expect(row).toBeVisible();
  const cells = row.getByRole('cell');
  await expect(cells.nth(1)).toHaveAccessibleName(String(values.onHand));
  await expect(cells.nth(2)).toHaveAccessibleName(String(values.reserved));
  await expect(cells.nth(3)).toHaveAccessibleName(String(values.available));
}

test('AC2 O01 — Waiter reservation, Chef preparing and ready, Manager inventory', async ({ page, browser, request }) => {
  const table = tableLabel();
  const initial = await inventory(request);
  const chef = await browser.newPage();
  const manager = await browser.newPage();
  try {
    await signIn(manager, accounts.manager, 'manager/inventory');
    await expectManagerTomato(manager, initial);
    await signIn(page, accounts.waiter, 'waiter/new-order');
    const result = await submit(page, table);
    expect(result.status()).toBe(201);
    const order = await result.json() as Order;
    await expect(page.getByText(`Order #${order.orderNumber} sent to the kitchen`)).toBeVisible();
    const reserved = { onHand: initial.onHand, reserved: initial.reserved + 300, available: initial.available - 300 };
    expect(await inventory(request)).toMatchObject(reserved);
    await expectManagerTomato(manager, reserved);
    await signIn(chef, accounts.chef, 'chef/kitchen');
    await chef.getByRole('button', { name: `Start preparing order #${order.orderNumber}` }).click();
    await expect(chef.getByRole('button', { name: `Mark as ready order #${order.orderNumber}` })).toBeVisible();
    const consumed = { onHand: initial.onHand - 300, reserved: initial.reserved, available: initial.available - 300 };
    expect(await inventory(request)).toMatchObject(consumed);
    await expectManagerTomato(manager, consumed);
    await chef.getByRole('button', { name: `Mark as ready order #${order.orderNumber}` }).click();
    await expect(chef.getByRole('region', { name: 'Ready' }).getByText(`#${order.orderNumber} · Table ${table}`, { exact: true })).toBeVisible();
    expect(await inventory(request)).toMatchObject(consumed);
    await expectManagerTomato(manager, consumed);
  } finally {
    await chef.close(); await manager.close();
    await cancelPending(request, table);
    await adjust(request, await inventory(request), initial.onHand);
  }
});
