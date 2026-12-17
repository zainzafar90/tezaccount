import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetClientErrorReporterForTest } from '../../app/client-error-reporter';
import type { SearchPartyHit, SearchProductHit } from './masters-search.api';
import { resetSyncDbHandleForTest } from './masters-sync-db';
import {
  clearMastersSyncCache, ensureMastersSynced, getMastersSyncSnapshot, refreshMastersSync,
} from './masters-sync-store';
import { CAPPED_COOLDOWN_MS, SYNC_MAX_PAGES } from './masters-sync-transport';

const CUST_1: SearchPartyHit = { id: 'c1', accountNumber: '1001', businessName: 'Alpha Traders', phone: '0300', termDays: 0, status: 'active' };
const CUST_2: SearchPartyHit = { id: 'c2', accountNumber: '1002', businessName: 'Beta Motors', phone: '0301', termDays: 0, status: 'active' };
const PROD_1: SearchProductHit = {
  id: 'p1', code: 'SKU-1', sku: 'SKU-1', barcode: '123', name: 'Solar Inverter', productType: 'stock',
  defaultBusinessUnitId: null, salePrice: 5000, purchaseCost: 4000, lowStockThreshold: 1, stockOnHand: 6,
  lots: [{ id: 'lot-1', lotCode: 'L1', qtyRemaining: 6, supplierWarrantyUntil: null }], status: 'active',
};

function installMemoryIdb(store = new Map<string, unknown>()) {
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: vi.fn(),
    close: vi.fn(),
    transaction: () => ({
      objectStore: () => ({
        get: (key: string) => {
          const req: Record<string, unknown> = { result: store.get(key) };

          queueMicrotask(() => (req.onsuccess as (() => void) | undefined)?.());

          return req;
        },
        put: (val: unknown, key: string) => {
          store.set(key, val);
          queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
        },
        clear: () => {
          store.clear();
          queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
        },
      }),
      oncomplete: undefined as (() => void) | undefined,
    }),
  };
  let tx: { oncomplete?: () => void } = {};

  fakeDb.transaction = () => {
    tx = {};

    return {
      objectStore: () => ({
        get: (key: string) => {
          const req: Record<string, unknown> = { result: store.get(key) };

          queueMicrotask(() => (req.onsuccess as (() => void) | undefined)?.());

          return req;
        },
        put: (val: unknown, key: string) => {
          store.set(key, val);
          queueMicrotask(() => tx.oncomplete?.());
        },
        clear: () => {
          store.clear();
          queueMicrotask(() => tx.oncomplete?.());
        },
      }),
      get oncomplete() {
        return tx.oncomplete;
      },
      set oncomplete(fn: (() => void) | undefined) {
        tx.oncomplete = fn;
      },
    };
  };

  vi.stubGlobal('indexedDB', {
    open: () => {
      const req: Record<string, unknown> = { result: fakeDb };

      queueMicrotask(() => (req.onsuccess as (() => void) | undefined)?.());

      return req;
    },
  });

  return store;
}

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('masters-sync-store lifecycle & cap cooldown', () => {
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

  it('stops capped refetch loops across focus, force refresh, and page reload cooldown', async () => {
    const idbStore = installMemoryIdb();
    let syncCalls = 0;

    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.startsWith('/api/masters/sync')) {
        syncCalls += 1;

        return jsonRes({
          type: 'customers', serverTime: '2026-12-17T10:00:00.000Z', full: true,
          hasMore: true, nextCursorId: `cursor-${syncCalls}`, items: [CUST_1],
        });
      }

      return jsonRes({ ok: true }, 202);
    }));

    await ensureMastersSynced('u1:org1:all:customers', 'customers');
    expect(syncCalls).toBe(SYNC_MAX_PAGES);
    expect(getMastersSyncSnapshot<SearchPartyHit>('u1:org1:all:customers')).toMatchObject({
      capped: true, ready: false, syncing: false, items: [],
    });

    await ensureMastersSynced('u1:org1:all:customers', 'customers');
    refreshMastersSync(['customers']);
    await vi.advanceTimersByTimeAsync(100);
    expect(syncCalls).toBe(SYNC_MAX_PAGES);

    const persistedCapped = idbStore.get('u1:org1:all:customers');

    clearMastersSyncCache();
    await vi.advanceTimersByTimeAsync(10);
    idbStore.set('u1:org1:all:customers', persistedCapped);
    await ensureMastersSynced('u1:org1:all:customers', 'customers');

    expect(syncCalls).toBe(SYNC_MAX_PAGES);
    expect(getMastersSyncSnapshot<SearchPartyHit>('u1:org1:all:customers').capped).toBe(true);

    vi.advanceTimersByTime(CAPPED_COOLDOWN_MS + 1_000);
    await ensureMastersSynced('u1:org1:all:customers', 'customers');
    expect(syncCalls).toBe(SYNC_MAX_PAGES * 2);
  });

  it('recovers from a truncated delta with a fresh active pull and pins branch headers per sync key', async () => {
    installMemoryIdb();
    let deltaCalls = 0;
    let fullCalls = 0;
    const seenBranches: Array<string | null> = [];

    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');

      if (url.searchParams.get('type') === 'products') {
        seenBranches.push(new Headers(init?.headers).get('X-Branch-Id'));

        return jsonRes({
          type: 'products', serverTime: '2026-12-17T10:00:00.000Z', full: true,
          hasMore: false, nextCursorId: null, items: [PROD_1],
        });
      }

      if (url.searchParams.has('updatedAfter')) {
        deltaCalls += 1;

        return jsonRes({
          type: 'customers', serverTime: '2026-12-17T10:05:00.000Z', full: false,
          hasMore: true, nextCursorId: `d-${deltaCalls}`, items: [CUST_1],
        });
      }

      fullCalls += 1;

      return jsonRes({
        type: 'customers', serverTime: '2026-12-17T10:05:01.000Z', full: true,
        hasMore: false, nextCursorId: null, items: [CUST_1, CUST_2],
      });
    }));

    await ensureMastersSynced('u1:org1:all:customers', 'customers');
    expect(fullCalls).toBe(1);

    await ensureMastersSynced('u1:org1:all:customers', 'customers', true);
    expect(deltaCalls).toBe(SYNC_MAX_PAGES);
    expect(fullCalls).toBe(2);
    expect(getMastersSyncSnapshot<SearchPartyHit>('u1:org1:all:customers')).toMatchObject({
      ready: true, capped: false, items: [CUST_1, CUST_2],
    });

    await ensureMastersSynced('u1:org1:br-east:1:products', 'products', false, 'br-east');
    expect(seenBranches).toEqual(['br-east']);
    expect(getMastersSyncSnapshot<SearchProductHit>('u1:org1:br-east:1:products').items[0]?.lots).toHaveLength(1);
  });
});
