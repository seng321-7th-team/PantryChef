import { describe, expect, it } from 'vitest';
import type { InventoryItem, StockMovement } from '../types';
import { createMockInventoryService } from './mockInventoryService';
import { sampleInventory } from './sampleScreens';

const user = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };

function movement(id: string, ingredientId: string, type: StockMovement['type'], createdAt: string): StockMovement {
  return { id, ingredientId, ingredientName: 'Rice', unit: 'g', type, quantity: 10, onHandAfter: 10, reservedAfter: 0, performedBy: user, createdAt };
}

function inventory(): InventoryItem[] {
  const items = sampleInventory();
  // One inactive ingredient with a low stock flag, which lowStock=true must leave out.
  items[0] = { ...items[0]!, ingredientActive: false, lowStock: true };
  return items;
}

describe('createMockInventoryService', () => {
  it('pages the stock levels in the given order', async () => {
    const service = createMockInventoryService({ items: inventory() });
    const page = await service.listInventory({ page: 2, size: 3 });
    expect(page.page).toEqual({ number: 2, size: 3, totalItems: 8, totalPages: 3 });
    expect(page.items.map((item) => item.ingredientName)).toEqual(['Chicken breast', 'Minced beef', 'Rice']);
  });

  it('filters by the active flag and by low stock of active ingredients', async () => {
    const service = createMockInventoryService({ items: inventory() });
    const inactive = await service.listInventory({ page: 1, size: 50, active: false });
    expect(inactive.items.map((item) => item.ingredientName)).toEqual(['Eggs']);
    const low = await service.listInventory({ page: 1, size: 50, lowStock: true });
    expect(low.items.every((item) => item.ingredientActive && item.lowStock)).toBe(true);
    expect(low.items.map((item) => item.ingredientName)).not.toContain('Eggs');
    expect(low.page.totalItems).toBe(low.items.length);
  });

  it('answers 400 VALIDATION_FAILED for a size outside 1–100', async () => {
    const service = createMockInventoryService({ items: inventory() });
    await expect(service.listInventory({ page: 1, size: 101 })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });

  it('returns movements newest first, filtered before paging', async () => {
    const service = createMockInventoryService({
      items: [],
      movements: [
        movement('m-1', 'i-1', 'ADJUSTMENT', '2026-12-05T10:00:00Z'),
        movement('m-2', 'i-2', 'RESERVE', '2026-12-07T10:00:00Z'),
        movement('m-3', 'i-1', 'CONSUME', '2026-12-06T10:00:00Z'),
      ],
    });
    const all = await service.listMovements({ page: 1, size: 20 });
    expect(all.items.map((m) => m.id)).toEqual(['m-2', 'm-3', 'm-1']);
    const forOne = await service.listMovements({ page: 1, size: 1, ingredientId: 'i-1' });
    expect(forOne.items.map((m) => m.id)).toEqual(['m-3']);
    expect(forOne.page).toEqual({ number: 1, size: 1, totalItems: 2, totalPages: 2 });
    const window = await service.listMovements({ page: 1, size: 20, from: '2026-12-06T00:00:00Z', to: '2026-12-07T10:00:00Z' });
    expect(window.items.map((m) => m.id)).toEqual(['m-3']);
    const adjustments = await service.listMovements({ page: 1, size: 20, type: 'ADJUSTMENT' });
    expect(adjustments.items.map((m) => m.id)).toEqual(['m-1']);
  });
});

describe('createMockInventoryService low-stock alerts', () => {
  it('lists the active low-stock rows of every page, lowest available first', async () => {
    const [first, second, third] = inventory();
    const service = createMockInventoryService({
      items: [
        { ...first!, available: 5, lowStock: true, ingredientActive: true },
        { ...second!, available: 1, lowStock: true, ingredientActive: true },
        { ...third!, available: 0, lowStock: true, ingredientActive: false },
      ],
    });
    const { items } = await service.listLowStockAlerts();
    expect(items.map((item) => item.ingredientId)).toEqual([second!.ingredientId, first!.ingredientId]);
  });
});
