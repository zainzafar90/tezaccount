import { describe, expect, it } from 'vitest';
import { shop } from './workflow-shop.fixture.js';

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
  items: SyncedParty[];
  nextCursorId: string | null;
  serverTime: string;
}

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/masters/sync delta sync engine (PostgreSQL)', () => {
  it('syncs active snapshot without liveKhataToken, returns incremental diffs & tombstones, and enforces tenant isolation', async () => {
    const s1 = await shop();
    const s2 = await shop();

    const r1 = await s1.request('masters/customers', { accountNumber: 'SYNC-01', businessName: 'Alarab Mobiles', phone: '03001112222', termDays: 15 });
    const r2 = await s1.request('masters/customers', { accountNumber: 'SYNC-02', businessName: 'Khan Electronics', phone: '03002223333', termDays: 0 });
    const rOther = await s2.request('masters/customers', { accountNumber: 'OTHER-01', businessName: 'Other Tenant', phone: '', termDays: 0 });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(rOther.status).toBe(201);

    const c1 = ((await r1.json()) as { customer: { id: string } }).customer;
    const c2 = ((await r2.json()) as { customer: { id: string } }).customer;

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
  });
});
