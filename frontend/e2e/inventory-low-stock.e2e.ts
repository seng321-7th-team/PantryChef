import { test, expect } from '@playwright/test';
import { accounts, adjust, auth, inventory, signIn } from './helpers';
import type { LowStockAlertList } from '../src/api/types';

test('AC4 A05/A06 — 51 qualifying records, 50+1 page integrity, threshold and restock', async ({ page, request }) => {
  const ingredient = await inventory(request, 'S4 Demo Low Stock 001');
  const manager = await auth(request, accounts.manager);
  const alerts = async () => {
    const response = await request.get('/v1/inventory/low-stock-alerts', manager);
    expect(response.ok()).toBeTruthy();
    return (await response.json() as LowStockAlertList).items;
  };
  const names = (items: Awaited<ReturnType<typeof alerts>>) => items.map(i => i.ingredientName).sort();
  try {
    const original = await alerts(); expect(original).toHaveLength(51);
    expect(names(original)).not.toContain('S4 Demo Inactive Low Stock');
    expect(names(original)).not.toContain('S4 Demo Sufficient Stock');
    await signIn(page, accounts.manager, 'manager/inventory');
    const stock = page.getByRole('region', { name: 'Stock', exact: true });
    const rows = stock.getByRole('rowheader');
    await expect(page.getByText('51 ingredients at or below their low-stock threshold')).toBeVisible();
    await page.getByRole('button', { name: 'Low stock only' }).click();
    await expect(rows).toHaveCount(50);
    const first = await rows.allTextContents();
    await stock.getByRole('button', { name: 'Next' }).click();
    await expect(rows).toHaveCount(1);
    const second = await rows.allTextContents();
    expect([...first, ...second].map(n => n.trim()).sort()).toEqual(names(original));
    await expect(page.getByText('51 ingredients at or below their low-stock threshold')).toBeVisible();
    await adjust(request, ingredient, 200);
    expect(await inventory(request, ingredient.ingredientName)).toMatchObject({ available: 200, lowStock: true });
    expect(await alerts()).toHaveLength(51);
    await page.reload();
    await page.getByRole('button', { name: 'Low stock only' }).click();
    await expect(rows).toHaveCount(50);
    await page.getByRole('button', { name: `Adjust stock: ${ingredient.ingredientName}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Change in on-hand quantity (g)').fill('1');
    await dialog.getByLabel('Reason (required)').selectOption('PHYSICAL_COUNT_CORRECTION');
    await dialog.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(page.getByText('50 ingredients at or below their low-stock threshold')).toBeVisible();
    await expect(rows).toHaveCount(50);
    expect((await rows.allTextContents()).map(n => n.trim()).sort()).toEqual(names(original).filter(n => n !== ingredient.ingredientName));
    expect(await alerts()).toHaveLength(50);
  } finally { await adjust(request, await inventory(request, ingredient.ingredientName), ingredient.onHand); }
});
