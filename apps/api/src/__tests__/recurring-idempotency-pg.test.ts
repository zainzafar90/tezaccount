import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, recurringExecutions, withTenantTx } from '@tezaccount/db';
import { eq } from 'drizzle-orm';
import { createApp } from '../app.js';
import { loadApiConfig } from '../config/env.js';
import { todayIsoDate } from '../infra/tenant-context.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';

function shift(days: number) {
  const dt = new Date(todayIsoDate() + 'T00:00:00Z');

  dt.setUTCDate(dt.getUTCDate() + days);

  return dt.toISOString().slice(0, 10);
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Recurring execution idempotency', () => {
  const config = loadApiConfig();
  const adminDb = createDb(config.databaseAdminUrl);
  const db = createDb(config.databaseUrl);
  let org: string;
  let actorId: string;

  function post(path: string, body: object, key?: string) {
    const app = createApp({
      db, adminDb, resolveSession: async () => ({
        organizationId: org, actorId, actorRole: 'owner', isOrgAdmin: true, canOverrideWarranty: false,
      }),
    });
    const headers: Record<string, string> = { 'content-type': 'application/json' };

    if (key) {
      headers['Idempotency-Key'] = key;
    }

    return app.request('/api/recurring/' + path, { method: 'POST', headers, body: JSON.stringify(body) });
  }

  async function overdueTemplate(name: string) {
    const response = await post('templates', {
      templateType: 'EP', name, nextRunDate: shift(-2), processAsDraft: true, pattern: 'daily', payload: { amountMajor: '50.00' },
    });

    expect(response.status, await response.clone().text()).toBe(201);

    return (await response.json() as { template: { id: string } }).template.id;
  }

  async function executionDates(templateId: string) {
    const rows = await withTenantTx(db, org, tx => tx.select().from(recurringExecutions).where(eq(recurringExecutions.templateId, templateId)));

    return rows.map(row => row.scheduledDate).sort();
  }

  beforeAll(async () => {
    const slug = 'rec-idem-' + crypto.randomUUID().slice(0, 12);

    org = (await bootstrapTenantOrg(adminDb, { name: 'Recurring Idem', slug })).org.id;
    actorId = await ensureOrgOwnerUser(adminDb, org, slug + '@example.test');
  });

  it('replays the first execution instead of posting the next overdue occurrence', async () => {
    const id = await overdueTemplate('Replay Rent');
    const key = 'rec-replay-' + id;
    const first = await post('templates/' + id + '/execute', {}, key);
    const firstBody = await first.json();
    const retry = await post('templates/' + id + '/execute', {}, key);

    expect(first.status, JSON.stringify(firstBody)).toBe(201);
    expect(retry.status).toBe(201);
    expect(await retry.json()).toEqual(firstBody);
    expect(await executionDates(id)).toEqual([shift(-2)]);
  });

  it('rejects the same key with a different scheduledDate', async () => {
    const id = await overdueTemplate('Mismatch Rent');
    const key = 'rec-mismatch-' + id;

    expect((await post('templates/' + id + '/execute', {}, key)).status).toBe(201);

    const conflict = await post('templates/' + id + '/execute', { scheduledDate: shift(-1) }, key);

    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'IDEMPOTENCY_PAYLOAD_MISMATCH' });
    expect(await executionDates(id)).toEqual([shift(-2)]);
  });
});
