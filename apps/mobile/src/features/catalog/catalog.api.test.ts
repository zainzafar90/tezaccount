import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogSnapshot } from './catalog.types';

const files = new Map<string, unknown>();

vi.mock('../../core/json-file-store', () => ({
  readJsonFile: (name: string) => (files.has(name) ? { status: 'ok', value: files.get(name) } : { status: 'missing' }),
  writeJsonFile: (name: string, value: unknown) => {
    files.set(name, value);
  },
}));

const requestJsonMock = vi.fn();

vi.mock('../../core/http-client', () => ({
  requestJson: (...args: unknown[]) => requestJsonMock(...args),
}));

import { fetchCatalog, readCachedCatalog } from './catalog.api';

function prodHit(id: string, code: string, overrides: Record<string, unknown> = {}) {
  return {
    id, code, sku: code, barcode: null, name: `Item ${code}`, productType: 'stock',
    salePrice: 100, salePriceMinor: '10000', itemDiscountBps: 0, stockOnHand: 5, status: 'active',
    ...overrides,
  };
}

describe('mobile catalog delta sync', () => {
  beforeEach(() => {
    files.clear();
    requestJsonMock.mockReset();
  });

  it('pulls paginated full sync, keeps zero-stock active items, saves cursor, then applies delta updates', async () => {
    requestJsonMock
      .mockResolvedValueOnce({
        serverTime: '2026-12-17T10:00:00.000Z', full: true, hasMore: true, nextCursorId: 'p1',
        items: [prodHit('p1', 'A-1'), prodHit('p-empty', 'Z-0', { stockOnHand: 0 })],
      })
      .mockResolvedValueOnce({
        serverTime: '2026-12-17T10:00:01.000Z', full: true, hasMore: false, nextCursorId: null,
        items: [prodHit('p2', 'B-2', { productType: 'service', stockOnHand: 0 })],
      });

    const initial = await fetchCatalog('org-1');

    expect(initial.version).toBe(2);
    expect(initial.cursor).toBe('2026-12-17T10:00:00.000Z');
    expect(initial.products.map((p) => [p.id, p.stockOnHand])).toEqual([['p1', 5], ['p2', 0], ['p-empty', 0]]);
    expect(requestJsonMock).toHaveBeenNthCalledWith(1, '/api/masters/sync?type=products&limit=500', expect.anything());
    expect(requestJsonMock).toHaveBeenNthCalledWith(2, '/api/masters/sync?type=products&limit=500&cursorId=p1', expect.anything());

    /* Next refresh sends updatedAfter, keeps sold-out items at 0 stock, and removes archived items */
    requestJsonMock.mockResolvedValueOnce({
      serverTime: '2026-12-17T10:05:00.000Z', full: false, hasMore: false, nextCursorId: null,
      items: [
        prodHit('p1', 'A-1', { stockOnHand: 0 }),
        prodHit('p-empty', 'Z-0', { status: 'archived', stockOnHand: 0 }),
        prodHit('p3', 'C-3', { salePriceMinor: '25000', stockOnHand: 4 }),
      ],
    });

    const updated = await fetchCatalog('org-1');

    expect(requestJsonMock).toHaveBeenNthCalledWith(
      3,
      '/api/masters/sync?type=products&limit=500&updatedAfter=2026-12-17T10%3A00%3A00.000Z',
      expect.anything()
    );
    expect(updated.cursor).toBe('2026-12-17T10:05:00.000Z');
    expect(updated.products.map((p) => [p.id, p.stockOnHand])).toEqual([['p1', 0], ['p2', 0], ['p3', 4]]);
    expect(readCachedCatalog('org-1')?.cursor).toBe('2026-12-17T10:05:00.000Z');
  });

  it('forces one full active sync when upgrading a v1 cache that hid zero-stock items, and handles cap fallback', async () => {
    const legacy: CatalogSnapshot = { savedAt: 1, cursor: '2026-12-17T09:00:00.000Z', products: [] };

    files.set('catalog-org-2.json', legacy);
    requestJsonMock.mockResolvedValueOnce({
      serverTime: '2026-12-17T11:00:00.000Z', full: true, hasMore: false, nextCursorId: null,
      items: [prodHit('p1', 'A-1'), prodHit('p0', 'A-0', { stockOnHand: 0 })],
    });

    const upgraded = await fetchCatalog('org-2');

    expect(upgraded.version).toBe(2);
    expect(upgraded.cursor).toBe('2026-12-17T11:00:00.000Z');
    expect(upgraded.products.map((p) => p.id)).toEqual(['p0', 'p1']);
    expect(requestJsonMock).toHaveBeenCalledWith('/api/masters/sync?type=products&limit=500', expect.anything());

    /* Truncated delta triggers full active sync fallback */
    requestJsonMock.mockReset();

    for (let i = 0; i < 20; i += 1) {
      requestJsonMock.mockResolvedValueOnce({
        serverTime: '2026-12-17T12:00:00.000Z', full: false, hasMore: true, nextCursorId: `d-${i}`,
        items: [prodHit('p1', 'A-1')],
      });
    }

    requestJsonMock.mockResolvedValueOnce({
      serverTime: '2026-12-17T12:00:01.000Z', full: true, hasMore: false, nextCursorId: null,
      items: [prodHit('p9', 'NEW-9')],
    });

    const recovered = await fetchCatalog('org-2');

    expect(requestJsonMock).toHaveBeenCalledTimes(21);
    expect(recovered.cursor).toBe('2026-12-17T12:00:01.000Z');
    expect(recovered.products.map((p) => p.id)).toEqual(['p9']);
  });
});
