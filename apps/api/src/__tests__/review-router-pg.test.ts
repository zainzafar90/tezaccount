import { AsyncLocalStorage } from 'node:async_hooks';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '@tezaccount/db';
import { describe, expect, it, vi } from 'vitest';
import {
  authSessions, branches, createPgPool, customers, orgMemberPolicies, organizations, withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { createApp } from '../app.js';
import { loadApiConfig } from '../config/env.js';
import { createReviewDatabaseProvider, reviewDatabaseUrl, type ReviewDatabaseProvider } from '../infra/review-database.js';
import { flushPendingSnapshotRefreshes, getLastSnapshotRefreshError } from '../modules/ledger/ledger-month-snapshot-builder.helper.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { seedDemoShopSubscription } from '../modules/tenant/seed-demo-subscription.helper.js';
import { admin } from './report-cutoff.fixture.js';
import { db, today } from './workflow-shop.fixture.js';

const template = process.env.REVIEW_TEST_TEMPLATE;

function hold(owner: TezAccountDb, id: string, reviewOwnerId: string) {
  return owner.update(organizations).set({ reviewAsOf: today, migrationHold: true, reviewOwnerId })
    .where(eq(organizations.id, id));
}

async function primary() {
  const slug = 'review-' + crypto.randomUUID();
  const email = slug + '@example.test';
  const { org, branch } = await bootstrapTenantOrg(admin, { name: 'Source', slug });
  const actorId = await ensureOrgOwnerUser(admin, org.id, email);
  const sessionId = crypto.randomUUID();
  const currentSession = new AsyncLocalStorage<string>();
  const token = crypto.randomUUID();

  await admin.insert(authSessions).values({
    id: sessionId, userId: actorId, token: crypto.randomUUID(), activeOrganizationId: org.id,
    expiresAt: new Date(Date.now() + 60000),
  });
  await admin.insert(customers).values({
    organizationId: org.id, accountNumber: 'C', businessName: 'Primary only', portalEnabled: true, liveKhataToken: token,
  });

  function app(getReviewDb?: ReviewDatabaseProvider, actor = actorId) {
    return createApp({
      db, adminDb: admin, getReviewDb,
      auth: {
        handler: async () => new Response(null),
        getSession: async () => {
          const key = currentSession.getStore() ?? sessionId;
          const [session] = await admin.select().from(authSessions).where(eq(authSessions.id, key));

          return { user: { id: actor }, session: { id: key, activeOrganizationId: session?.activeOrganizationId } };
        },
      },
    });
  }

  return { app, actorId, currentSession, email, id: org.id, branchId: branch.id, token };
}

function post(body: object) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

it('derives only a review database with read-only defaults while retaining connection options', () => {
  const id = crypto.randomUUID();
  const url = new URL(reviewDatabaseUrl('postgresql://localhost/main?sslmode=require&options=-c%20jit%3Doff', id));

  expect(url.pathname).toBe('/review_' + id.replaceAll('-', ''));
  expect(url.searchParams.get('sslmode')).toBe('require');
  expect(url.searchParams.get('options')).toBe('-c jit=off -c default_transaction_read_only=on');
  expect(() => reviewDatabaseUrl('postgresql://localhost/main', 'other')).toThrow();
});

describe.skipIf(!process.env.RUN_PG_TESTS)('Owner review isolation', () => {
  it('denies fallback, other administrators, disabled membership and failed target verification', async () => {
    const { app, actorId, email, id, token } = await primary();
    const other = await ensureOrgOwnerUser(admin, id, crypto.randomUUID() + '@example.test');
    const lookup = vi.fn(() => db);
    const fallback = { organizationId: id, actorId, actorRole: 'owner' as const, isOrgAdmin: true, canOverrideWarranty: true };

    await hold(admin, id, actorId);

    for (const options of [{ devFallbackSession: fallback }, { resolveSession: async () => fallback }]) {
      const untrusted = createApp({ db, adminDb: admin, getReviewDb: lookup, ...options });

      expect((await untrusted.request('/api/masters')).status).toBe(403);
    }

    expect((await app(lookup, other).request('/api/masters')).status).toBe(403);
    expect((await app(lookup).request('/api/public/khata/' + token)).status).toBe(404);
    expect((await app(lookup).request('/api/masters/customers', post({}))).status).toBe(409);
    expect(lookup).not.toHaveBeenCalled();
    expect((await app().request('/api/masters')).status).toBe(503);
    expect((await app(lookup).request('/api/masters')).status).toBe(503);
    expect(lookup).toHaveBeenCalledExactlyOnceWith(id);

    const alternate = await bootstrapTenantOrg(admin, { name: 'Alternate', slug: 'alternate-' + crypto.randomUUID() });

    await ensureOrgOwnerUser(admin, alternate.org.id, email);
    await admin.update(organizations).set({ migrationHold: false, reviewAsOf: null, reviewOwnerId: null }).where(eq(organizations.id, id));
    await admin.update(orgMemberPolicies).set({ status: 'inactive' })
      .where(and(eq(orgMemberPolicies.organizationId, id), eq(orgMemberPolicies.userId, actorId)));
    await hold(admin, id, actorId);
    expect((await app(lookup).request('/api/masters')).status).toBe(403);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it.skipIf(!template)('serves only the isolated read-only books and switches back to ordinary books', async () => {
    const { app, actorId, id, branchId, currentSession, email } = await primary();
    const other = await bootstrapTenantOrg(admin, { name: 'Other', slug: 'other-' + crypto.randomUUID() });
    const config = loadApiConfig();
    const getReviewDb = createReviewDatabaseProvider(config.databaseUrl);
    const reader = getReviewDb(id);
    const name = 'review_' + id.replaceAll('-', '');
    const url = new URL(config.databaseAdminUrl);
    const secondSession = crypto.randomUUID();

    url.pathname = '/' + name;
    await ensureOrgOwnerUser(admin, other.org.id, email);
    await admin.insert(authSessions).values({
      id: secondSession, userId: actorId, token: crypto.randomUUID(), activeOrganizationId: other.org.id,
      expiresAt: new Date(Date.now() + 60000),
    });
    await admin.execute(sql`CREATE DATABASE ${sql.identifier(name)} TEMPLATE ${sql.identifier(template ?? '')}`);

    const ownerPool = createPgPool(url.toString());

    try {
      const owner = drizzle(ownerPool, { schema });
      const server = app(getReviewDb);
      const request = (path: string, body?: object) => server.request('/api/' + path, body ? post(body) : undefined);

      expect(await owner.select({ id: organizations.id }).from(organizations)).toEqual([]);
      await owner.insert(organizations).values({ id, name: 'Isolated books', slug: 'review' });
      await owner.insert(customers).values({ organizationId: id, accountNumber: 'C', businessName: 'Replacement only' });
      await owner.insert(branches).values({ organizationId: id, name: 'Review branch', code: 'REV', isDefault: true });
      await seedDemoShopSubscription(owner, id);
      await hold(admin, id, actorId);
      expect((await request('masters')).status).toBe(503);
      await hold(owner, id, crypto.randomUUID());
      expect((await request('masters')).status).toBe(503);
      await hold(owner, id, actorId);
      await owner.update(organizations).set({ reviewAsOf: '2020-01-01' }).where(eq(organizations.id, id));
      expect((await request('masters')).status).toBe(503);
      await hold(owner, id, actorId);
      expect((await request('session')).status).toBe(200);
      expect((await request('pos/products')).status).toBe(404);
      expect((await request('pos/checkout', {})).status).toBe(409);
      expect((await request('sales/invoices', {})).status).toBe(409);
      expect((await request('platform/integrations', {})).status).toBe(409);
      expect((await request('tax/fiscal-outbox/enqueue', {})).status).toBe(409);
      expect((await request('masters')).status).toBe(200);
      expect(await (await request('masters')).text()).toContain('Replacement only');
      expect(await (await request('masters')).text()).not.toContain('Primary only');
      expect(await (await request('settings/organization')).text()).toContain('Isolated books');
      expect(await (await request('shell/summary')).text()).toContain('Review branch');
      expect((await server.request('/api/masters', { headers: { 'X-Branch-Id': branchId } })).status).toBe(400);

      const profiles = await Promise.all(Array.from({ length: 8 }, (_, i) => {
        const read = async () => (await request('settings/organization')).text();

        return i % 2 ? currentSession.run(secondSession, read) : read();
      }));

      for (const [i, profile] of profiles.entries()) {
        expect(profile).toContain(i % 2 ? 'Other' : 'Isolated books');
        expect(profile).not.toContain(i % 2 ? 'Isolated books' : 'Other');
      }

      const statuses = await Promise.all([
        request('dashboard/overview'), request('settings/smart'), request('reports/catalog'),
        request('reports/run', { engineId: 'inventory_valuation' }),
        request('reports/export', { engineId: 'inventory_valuation', format: 'csv' }),
        request('accounting/statements'), request('masters?organizationId=' + other.org.id),
      ]);

      expect(statuses.map(r => r.status)).toEqual(Array(statuses.length).fill(200));
      await flushPendingSnapshotRefreshes();
      expect(getLastSnapshotRefreshError()).toBeNull();
      await expect(withTenantTx(reader, id, tx => tx.update(customers).set({ phone: 'changed' })))
        .rejects.toMatchObject({ cause: { code: '25006' } });

      expect((await request('session/active-organization', { organizationId: other.org.id })).status).toBe(200);
      expect(await (await request('settings/organization')).text()).toContain('Other');
      expect((await request('session/active-organization', { organizationId: id })).status).toBe(200);
      expect(await (await request('settings/organization')).text()).toContain('Isolated books');
      await owner.insert(organizations).values({ name: 'Unexpected', slug: 'unexpected' });
      expect((await request('masters')).status).toBe(503);
      expect(await admin.select({ name: customers.businessName }).from(customers).where(eq(customers.organizationId, id)))
        .toEqual([{ name: 'Primary only' }]);
    } finally {
      await Promise.all([reader.$client.end(), ownerPool.end()]);
      await admin.execute(sql`DROP DATABASE ${sql.identifier(name)}`);
    }
  }, 30000);
});
