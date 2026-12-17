import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetClientErrorReporterForTest } from '../../app/client-error-reporter';
import type { SearchProductHit } from './masters-search.api';
import { resetSyncDbHandleForTest } from './masters-sync-db';
import { clearMastersSyncCache, ensureMastersSynced, getMastersSyncSnapshot } from './masters-sync-store';

const PROD_1: SearchProductHit = {
  id: 'p1', code: 'SKU-1', sku: 'SKU-1', barcode: '123', name: 'Solar Inverter', productType: 'stock',
  defaultBusinessUnitId: null, salePrice: 5000, purchaseCost: 4000, lowStockThreshold: 1, stockOnHand: 6,
  lots: [{ id: 'lot-1', lotCode: 'L1', qtyRemaining: 6, supplierWarrantyUntil: null }], status: 'active',
};

function installFailingIdb(mode: 'open-blocked' | 'write-error') {
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: vi.fn(),
    close: vi.fn(),
    transaction: () => {
      const tx: Record<string, unknown> = { error: new DOMException('Quota exceeded', 'QuotaExceededError') };

      tx.objectStore = () => ({
        get: () => {
          const req: Record<string, unknown> = { result: undefined };

          queueMicrotask(() => (req.onsuccess as (() => void) | undefined)?.());

          return req;
        },
        put: () => {
          queueMicrotask(() => (tx.onerror as (() => void) | undefined)?.());
        },
        clear: () => {
          queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
        },
      });

      return tx;
    },
  };

  vi.stubGlobal('indexedDB', {
    open: () => {
      const req: Record<string, unknown> = { result: fakeDb };

      queueMicrotask(() => {
        if (mode === 'open-blocked') {
          (req.onblocked as (() => void) | undefined)?.();
        } else {
          (req.onsuccess as (() => void) | undefined)?.();
        }
      });

      return req;
    },
  });
}

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('masters-sync-store error handling & reporting', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T10:00:00.000Z'));
    vi.stubGlobal('window', { location: { origin: 'http://localhost', pathname: '/pos' } });
    vi.stubGlobal('navigator', { onLine: true });
    resetClientErrorReporterForTest();
    resetSyncDbHandleForTest();
    clearMastersSyncCache();
  });

  afterEach(() => {
    clearMastersSyncCache();
    resetSyncDbHandleForTest();
    resetClientErrorReporterForTest();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reports 5xx and malformed payloads, keeps valid cache usable, and backs off passive retries', async () => {
    const reports: Array<Record<string, unknown>> = [];
    let attempt = 0;

    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input === '/api/public/client-errors') {
        reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return jsonRes({ ok: true }, 202);
      }

      attempt += 1;

      if (attempt === 1) {
        return jsonRes({
          type: 'products', serverTime: '2026-12-17T10:00:00.000Z', full: true,
          hasMore: false, nextCursorId: null, items: [PROD_1],
        });
      }

      if (attempt === 2) {
        return jsonRes({ error: 'Database unavailable' }, 503);
      }

      if (attempt === 3) {
        return jsonRes({ unexpected: true }, 200);
      }

      return jsonRes({ error: 'Forbidden' }, 403);
    }));

    const key = 'u1:org1:br-1:1:products';

    await ensureMastersSynced(key, 'products', false, 'br-1');
    expect(getMastersSyncSnapshot<SearchProductHit>(key).items).toHaveLength(1);

    await ensureMastersSynced(key, 'products', true, 'br-1');
    const after503 = getMastersSyncSnapshot<SearchProductHit>(key);

    expect(after503).toMatchObject({ syncing: false, ready: true, lastError: 'Database unavailable' });
    expect(after503.items).toHaveLength(1);
    expect(reports.some((r) => r.source === 'masters_sync' && String(r.message).includes('Database unavailable'))).toBe(true);

    await ensureMastersSynced(key, 'products', false, 'br-1');
    expect(attempt).toBe(2);

    await ensureMastersSynced(key, 'products', true, 'br-1');
    const afterBad = getMastersSyncSnapshot<SearchProductHit>(key);

    expect(afterBad.syncing).toBe(false);
    expect(afterBad.lastError).toContain('Invalid masters sync response');

    const reportsBefore403 = reports.length;

    await ensureMastersSynced(key, 'products', true, 'br-1');
    expect(reports.length).toBe(reportsBefore403);
    await ensureMastersSynced(key, 'products', false, 'br-1');
    expect(attempt).toBe(4);
  });

  it('reports blocked or failing IndexedDB operations without hanging or breaking memory sync', async () => {
    const reports: Array<Record<string, unknown>> = [];

    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input === '/api/public/client-errors') {
        reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return jsonRes({ ok: true }, 202);
      }

      return jsonRes({
        type: 'products', serverTime: '2026-12-17T10:00:00.000Z', full: true,
        hasMore: false, nextCursorId: null, items: [PROD_1],
      });
    }));

    installFailingIdb('open-blocked');
    await ensureMastersSynced('u1:org1::1:products', 'products', false, null);
    expect(getMastersSyncSnapshot<SearchProductHit>('u1:org1::1:products').ready).toBe(true);
    expect(reports.some((r) => r.source === 'masters_sync' && String(r.message).includes('blocked'))).toBe(true);

    resetSyncDbHandleForTest();
    clearMastersSyncCache();
    installFailingIdb('write-error');
    await ensureMastersSynced('u1:org1::1:products', 'products', false, null);
    expect(getMastersSyncSnapshot<SearchProductHit>('u1:org1::1:products').ready).toBe(true);
    expect(reports.some((r) => r.source === 'masters_sync' && String(r.name) === 'QuotaExceededError')).toBe(true);
  });
});
