import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { customers, withTenantTx } from '@tezaccount/db';
import { createApp } from '../app.js';
import { adminDb, db, shop } from './workflow-shop.fixture.js';

interface SyncedParty {
  id: string;
  accountNumber: string;
  businessName: string;
  phone: string;
  termDays: number;
  status: string;
}

interface SyncResponse {
  type: string;
  full: boolean;
  hasMore: boolean;
  items: SyncedParty[];
  nextCursorId: string | null;
  serverTime: string;
}

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/masters/sync customers, suppliers, pagination & watermark (PostgreSQL)', () => {
  it('syncs customers and suppliers with pagination, tombstones, tenant isolation, and RBAC enforcement', async () => {
    const s1 = await shop();
    const s2 = await shop();

    const r1 = await s1.request('masters/customers', { accountNumber: 'SYNC-01', businessName: 'Alarab Mobiles', phone: '03001112222', termDays: 15 });
    const r2 = await s1.request('masters/customers', { accountNumber: 'SYNC-02', businessName: 'Khan Electronics', phone: '03002223333', termDays: 0 });
    const rOther = await s2.request('masters/customers', { accountNumber: 'OTHER-01', businessName: 'Other Tenant', phone: '', termDays: 0 });
    const sup1 = await s1.request('masters/suppliers', { accountNumber: 'SUP-A', businessName: 'Delta Parts', phone: '03110001111', termDays: 30 });
    const sup2 = await s1.request('masters/suppliers', { accountNumber: 'SUP-B', businessName: 'Omega Supply', phone: '03110002222', termDays: 10 });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(rOther.status).toBe(201);
    expect(sup1.status).toBe(201);
    expect(sup2.status).toBe(201);

    const c1 = ((await r1.json()) as { customer: { id: string } }).customer;
    const c2 = ((await r2.json()) as { customer: { id: string } }).customer;
    const sp1 = ((await sup1.json()) as { supplier: { id: string } }).supplier;
    const sp2 = ((await sup2.json()) as { supplier: { id: string } }).supplier;

    const initialRes = await s1.request('masters/sync?type=customers&limit=100');

    expect(initialRes.status).toBe(200);

    const initial = (await initialRes.json()) as SyncResponse;

    expect(initial.full).toBe(true);
    expect(initial.items.map((i) => i.id)).toContain(c1.id);
    expect(initial.items.map((i) => i.id)).toContain(c2.id);
    expect(initial.items.some((i) => i.accountNumber === 'OTHER-01')).toBe(false);
    expect(Object.keys(initial.items[0] ?? {})).not.toContain('liveKhataToken');

    const futureCursor = encodeURIComponent(new Date(Date.now() + 10_000).toISOString());
    const emptyRes = await s1.request(`masters/sync?type=customers&updatedAfter=${futureCursor}`);
    const emptyDelta = (await emptyRes.json()) as SyncResponse;

    expect(emptyDelta.full).toBe(false);
    expect(emptyDelta.items).toHaveLength(0);

    const beforeUpdate = encodeURIComponent(new Date().toISOString());

    await s1.request(`masters/customers/${c1.id}`, { businessName: 'Alarab Mobiles Updated' }, crypto.randomUUID(), 'PATCH');
    await s1.request(`masters/customers/${c2.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH');

    const deltaRes = await s1.request(`masters/sync?type=customers&updatedAfter=${beforeUpdate}`);
    const delta = (await deltaRes.json()) as SyncResponse;

    expect(delta.full).toBe(false);
    expect(delta.items.find((i) => i.id === c1.id)?.businessName).toBe('Alarab Mobiles Updated');
    expect(delta.items.find((i) => i.id === c2.id)?.status).toBe('inactive');

    /* Cursor pagination walks all active suppliers without skips or duplicates */
    const seenSupplierIds: string[] = [];
    let cursorId: string | null = null;
    let pages = 0;

    do {
      const qs = cursorId ? `masters/sync?type=suppliers&limit=1&cursorId=${cursorId}` : 'masters/sync?type=suppliers&limit=1';
      const pageRes = await s1.request(qs);

      expect(pageRes.status).toBe(200);

      const page = (await pageRes.json()) as SyncResponse;

      seenSupplierIds.push(...page.items.map((i) => i.id));
      cursorId = page.hasMore ? page.nextCursorId : null;
      pages += 1;
    } while (cursorId && pages < 10);

    expect(seenSupplierIds.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seenSupplierIds).size).toBe(seenSupplierIds.length);
    expect(seenSupplierIds).toContain(sp1.id);
    expect(seenSupplierIds).toContain(sp2.id);

    const beforeSupPatch = encodeURIComponent(new Date().toISOString());

    await s1.request(`masters/suppliers/${sp1.id}`, { businessName: 'Delta Parts Ltd' }, crypto.randomUUID(), 'PATCH');
    await s1.request(`masters/suppliers/${sp2.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH');

    const supDelta = (await (await s1.request(`masters/sync?type=suppliers&updatedAfter=${beforeSupPatch}`)).json()) as SyncResponse;

    expect(supDelta.items.find((i) => i.id === sp1.id)?.businessName).toBe('Delta Parts Ltd');
    expect(supDelta.items.find((i) => i.id === sp2.id)?.status).toBe('inactive');

    const restrictedApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: s1.orgId, actorId: crypto.randomUUID(), actorRole: 'viewer',
        isOrgAdmin: false, canOverrideWarranty: false, permissions: {},
      }),
    });
    const denied = await restrictedApp.request('/api/masters/sync?type=suppliers');

    expect(denied.status).toBe(403);
  });

  it('pins serverTime to an open concurrent transaction so slow commits are never missed', async () => {
    const s1 = await shop();
    let resolveEntered: (v: number) => void = () => undefined;
    let resolveRelease: () => void = () => undefined;
    const entered = new Promise<number>((resolve) => {
      resolveEntered = resolve;
    });
    const release = new Promise<void>((resolve) => {
      resolveRelease = resolve;
    });

    const slowWriter = withTenantTx(db, s1.orgId, async (tx) => {
      const [row] = await tx.select({ ts: sql<string>`transaction_timestamp()::timestamptz::text` }).from(sql`(SELECT 1) AS _t`);
      const txStartMs = Date.parse(row?.ts ?? '');

      await tx.update(customers).set({ businessName: 'Slow Commit Customer' }).where(eq(customers.id, s1.customerId));
      resolveEntered(txStartMs);
      await release;
    });

    const txStartMs = await entered;

    await new Promise((resolve) => setTimeout(resolve, 150));

    const beforeSyncMs = Date.now();
    const duringRes = await s1.request('masters/sync?type=customers&limit=100');

    expect(duringRes.status).toBe(200);

    const during = (await duringRes.json()) as SyncResponse;

    expect(during.items.find((c) => c.id === s1.customerId)?.businessName).toBe('Customer One');
    expect(Date.parse(during.serverTime)).toBeLessThanOrEqual(txStartMs + 5);
    expect(Date.parse(during.serverTime)).toBeLessThan(beforeSyncMs - 50);

    resolveRelease();
    await slowWriter;

    const afterRes = await s1.request(`masters/sync?type=customers&updatedAfter=${encodeURIComponent(during.serverTime)}`);

    expect(afterRes.status).toBe(200);

    const after = (await afterRes.json()) as SyncResponse;

    expect(after.items.find((c) => c.id === s1.customerId)?.businessName).toBe('Slow Commit Customer');
  });
});
