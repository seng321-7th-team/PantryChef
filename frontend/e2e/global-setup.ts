import { expect, request, type FullConfig } from '@playwright/test';
import { accounts, auth, inventory } from './helpers';
import type { LowStockAlertList, OrderPage, UserPage } from '../src/api/types';

export default async function globalSetup(config: FullConfig) {
  if (process.env.FINAL_FIXTURE_ENV !== 'e2e' || process.env.FINAL_TOMATO_OPENING_STOCK !== '30000') {
    throw new Error('Use the isolated Final E2E fixture (FINAL_FIXTURE_ENV=e2e, FINAL_TOMATO_OPENING_STOCK=30000)');
  }
  const baseURL = config.projects[0]?.use.baseURL;
  const api = await request.newContext({ ...(baseURL ? { baseURL } : {}) });
  try {
    const manager = await auth(api, accounts.manager);
    const [orders, staff, alerts] = await Promise.all([
      api.get('/v1/orders?size=1', manager), api.get('/v1/users?size=1', manager), api.get('/v1/inventory/low-stock-alerts', manager),
    ]);
    expect(orders.ok() && staff.ok() && alerts.ok()).toBeTruthy();
    expect((await orders.json() as OrderPage).page.totalItems).toBe(0);
    expect((await staff.json() as UserPage).page.totalItems).toBe(31);
    expect((await alerts.json() as LowStockAlertList).items).toHaveLength(51);
    expect(await inventory(api)).toMatchObject({ onHand: 30000, reserved: 0, available: 30000 });
  } finally { await api.dispose(); }
}
