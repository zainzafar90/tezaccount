import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  auditLogs, authSessions, organizations, orgMemberPolicies, withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { createApp } from '../app.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { admin } from './report-cutoff.fixture.js';
import { db, today } from './workflow-shop.fixture.js';

async function organization() {
  const slug = 'session-' + crypto.randomUUID().slice(0, 12);
  const { org } = await bootstrapTenantOrg(admin, { name: slug, slug });

  return org.id;
}

async function actor(start: string, target: string) {
  const email = crypto.randomUUID() + '@example.test';
  const userId = await ensureOrgOwnerUser(admin, start, email);
  const sessionId = crypto.randomUUID();

  await ensureOrgOwnerUser(admin, target, email);
  await admin.insert(authSessions).values({
    id: sessionId, userId, activeOrganizationId: start, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 600000),
  });

  const active = async (connection: TezAccountDb = admin) => {
    const [session] = await connection.select().from(authSessions).where(eq(authSessions.id, sessionId));

    return session?.activeOrganizationId;
  };
  const asApp = (connection: TezAccountDb = admin) => createApp({
    db, adminDb: connection,
    auth: {
      handler: async () => new Response(null, { status: 404 }),
      getSession: async () => ({
        user: { id: userId }, session: { id: sessionId, activeOrganizationId: await active(connection) },
      }),
    },
  });
  const app = asApp();
  const select = (organizationId: string, client = app) => client.request('/api/session/active-organization', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organizationId }),
  });
  const list = async () => {
    const response = await app.request('/api/session/organizations');

    expect(response.status).toBe(200);

    return (await response.json()) as { organizations: { id: string; isActive: boolean }[] };
  };
  const current = async () => (await app.request('/api/session')).json();

  return { userId, sessionId, app, select, current, active, list, asApp };
}

async function hold(organizationId: string, owner?: string) {
  await admin.update(organizations)
    .set({ migrationHold: true, reviewOwnerId: owner ?? null, reviewAsOf: owner ? today : null })
    .where(eq(organizations.id, organizationId));
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Owner-bound Organization review', () => {
  it('shows the cutoff only to the authorized active admin and audits a switch without enabling other writes', async () => {
    const start = await organization();
    const target = await organization();
    const owner = await actor(start, target);
    const other = await actor(start, target);

    await hold(target, owner.userId);

    expect(await owner.current()).toMatchObject({ organization: { id: start } });
    expect(JSON.stringify(await owner.current())).not.toContain('reviewAsOf');
    expect((await owner.list()).organizations.map(row => row.id)).toContain(target);
    expect((await other.list()).organizations.map(row => row.id)).toEqual([start]);
    expect((await other.select(target)).status).toBe(403);
    expect(await other.active()).toBe(start);
    expect((await owner.select(target)).status).toBe(200);
    expect(await owner.active()).toBe(target);

    const session = await owner.current();

    expect(session).toMatchObject({ hasOrganization: true, isOrgAdmin: true, organization: { id: target, reviewAsOf: today } });
    expect(JSON.stringify(session)).not.toContain('reviewOwnerId');

    const withoutReviewDatabase = await owner.app.request('/api/sales/invoices');

    expect(withoutReviewDatabase.status).toBe(503);
    expect(await withoutReviewDatabase.json()).toMatchObject({ code: 'REVIEW_UNAVAILABLE' });

    const audit = {
      organizationId: target, actorId: owner.userId, entityId: target, eventType: 'switch_organization', entityType: 'organization',
    };
    const changes = await withTenantTx(db, target, tx => tx.select().from(auditLogs).where(and(
      eq(auditLogs.organizationId, target), eq(auditLogs.eventType, audit.eventType),
    )));

    expect(changes).toMatchObject([{ ...audit, diffJson: { sessionId: owner.sessionId } }]);

    for (const delta of [
      { actorId: other.userId }, { entityId: start }, { entityType: 'customer' }, { eventType: 'edit' },
    ]) {
      await expect(withTenantTx(db, target, tx => tx.insert(auditLogs).values({ ...audit, ...delta })))
        .rejects.toMatchObject({ cause: { code: 'P5501' } });
    }

    await hold(target, other.userId);

    expect(await owner.current()).toMatchObject({ hasOrganization: false, organization: null });
    expect((await owner.app.request('/api/sales/invoices')).status).toBe(403);
    expect((await owner.list()).organizations.map(row => row.id)).toEqual([start]);
    expect(await owner.active()).toBe(target);
    expect((await owner.select(start)).status).toBe(200);
  });

  it('restricts isolated demos to owner-managed review markers and keeps primary writes locked', async () => {
    const start = await organization();
    const target = await organization();
    const owner = await actor(start, target);
    const other = await actor(start, target);
    const match = eq(organizations.id, target);
    const change = (fields: Partial<typeof organizations.$inferInsert>) => admin.update(organizations).set(fields).where(match);
    const invalid = { cause: { code: '23514' } };
    const locked = { cause: { code: 'P5501' } };

    expect(await owner.current()).not.toHaveProperty('organization.isolatedDemo');
    await expect(change({ isolatedDemo: true })).rejects.toMatchObject(invalid);
    await hold(target);
    await expect(change({ isolatedDemo: true })).rejects.toMatchObject(invalid);
    await hold(target, owner.userId);
    await expect(change({ isolatedDemo: true, name: 'Mixed change' })).rejects.toMatchObject(locked);
    await expect(withTenantTx(db, target, tx => tx.update(organizations).set({ isolatedDemo: true }).where(match)))
      .rejects.toMatchObject(locked);
    await change({ isolatedDemo: true });

    expect((await other.list()).organizations.map(row => row.id)).toEqual([start]);
    expect((await other.select(target)).status).toBe(403);
    expect((await owner.select(target)).status).toBe(200);

    const demo = await owner.current();

    expect(demo).toMatchObject({ organization: { id: target, isolatedDemo: true }, isOrgAdmin: true });
    expect(demo).not.toHaveProperty('organization.reviewAsOf');
    expect(demo).not.toHaveProperty('organization.reviewOwnerId');
    await expect(change({ reviewOwnerId: null, reviewAsOf: null, migrationHold: false })).rejects.toMatchObject(invalid);
    await expect(change({ name: 'Locked primary' })).rejects.toMatchObject(locked);
    await change({ isolatedDemo: false });
    expect(await owner.current()).toMatchObject({ organization: { reviewAsOf: today } });
    expect(await owner.current()).not.toHaveProperty('organization.isolatedDemo');
  });

  it('refuses inactive and non-admin reviewers, including fallback and stale memberships', async () => {
    const start = await organization();
    const target = await organization();
    const member = await actor(start, target);
    const suspended = await actor(start, target);

    await admin.update(orgMemberPolicies).set({ isOrgAdmin: false })
      .where(and(eq(orgMemberPolicies.organizationId, target), eq(orgMemberPolicies.userId, member.userId)));
    await admin.update(orgMemberPolicies).set({ status: 'suspended' })
      .where(and(eq(orgMemberPolicies.organizationId, target), eq(orgMemberPolicies.userId, suspended.userId)));

    for (const user of [member, suspended]) {
      await hold(target, user.userId);
      await admin.update(authSessions).set({ activeOrganizationId: null }).where(eq(authSessions.id, user.sessionId));

      expect((await user.list()).organizations.map(row => row.id)).toEqual([start]);
      expect((await user.select(target)).status).toBe(403);
      expect(await user.active()).toBe(start);

      await admin.update(authSessions).set({ activeOrganizationId: target }).where(eq(authSessions.id, user.sessionId));

      expect(await user.current()).toMatchObject({ organization: null });
      expect((await user.app.request('/api/sales/invoices')).status).toBe(403);
    }
  });

  it('rejects ordinary holds and expired sessions before switching', async () => {
    const start = await organization();
    const target = await organization();
    const owner = await actor(start, target);

    await hold(target);

    expect((await owner.select(target)).status).toBe(409);
    expect(await owner.active()).toBe(start);
    expect((await owner.list()).organizations.map(row => row.id)).toEqual([start]);

    await hold(target, owner.userId);
    await admin.update(authSessions).set({ expiresAt: new Date(0) }).where(eq(authSessions.id, owner.sessionId));

    expect((await owner.select(target)).status).toBe(401);
    expect(await owner.active()).toBe(start);
  });

  it('rolls back the session when PostgreSQL refuses the audit append', async () => {
    const start = await organization();
    const target = await organization();
    const owner = await actor(start, target);

    await hold(target, owner.userId);
    await admin.transaction(async tx => {
      await tx.execute(sql`CREATE TEMP TABLE audit_logs (LIKE public.audit_logs INCLUDING DEFAULTS, CHECK (false)) ON COMMIT DROP`);

      const result = await owner.select(target, owner.asApp(tx));

      expect(result.status).toBe(400);
      expect(await result.json()).toMatchObject({ code: 'INVALID_REFERENCE' });
      expect(await owner.active(tx)).toBe(start);
    });
    expect(await owner.active()).toBe(start);
  });
});
