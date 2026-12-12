import { AsyncLocalStorage } from 'node:async_hooks';
import { eq } from 'drizzle-orm';
import { authSessions, customers } from '@tezaccount/db';
import { createApp } from '../app.js';
import type { ReviewDatabaseProvider } from '../infra/review-database.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { admin } from './report-cutoff.fixture.js';
import { db } from './workflow-shop.fixture.js';

export async function createReviewOwner() {
  const slug = 'review-' + crypto.randomUUID();
  const email = slug + '@example.test';
  const { org, branch } = await bootstrapTenantOrg(admin, { name: 'Source', slug });
  const actorId = await ensureOrgOwnerUser(admin, org.id, email);
  const sessionId = crypto.randomUUID();
  const currentSession = new AsyncLocalStorage<string>();
  const token = crypto.randomUUID();

  await admin.insert(authSessions).values({
    id: sessionId, userId: actorId, token: crypto.randomUUID(), activeOrganizationId: org.id,
    expiresAt: new Date(Date.now() + 600000),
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
