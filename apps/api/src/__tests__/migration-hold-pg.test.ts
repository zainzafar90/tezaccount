import { eq, sql } from 'drizzle-orm';
import PgBoss from 'pg-boss';
import { describe, expect, it, vi } from 'vitest';
import {
  customers, fiscalOutboxEvents, organizations, portalPaymentNotifications, recurringExecutions,
  recurringTemplates, withTenantTx,
} from '@tezaccount/db';
import { loadApiConfig } from '../config/env.js';
import { JOB_QUEUES } from '../infra/jobs.js';
import { buildClosedMonthSnapshots } from '../modules/ledger/ledger-month-snapshot-builder.helper.js';
import { registerRecurringWorker } from '../modules/recurring/recurring.worker.js';
import { enqueueFiscalInvoiceOutbox } from '../modules/tax/fiscal-outbox.service.js';
import { admin } from './report-cutoff.fixture.js';
import { db, shop, today } from './workflow-shop.fixture.js';

async function hold(orgId: string, migrationHold = true) {
  const changed = await admin.update(organizations).set({ migrationHold }).where(eq(organizations.id, orgId))
    .returning({ migrationHold: organizations.migrationHold });

  expect(changed).toEqual([{ migrationHold }]);
}

async function blocked(operation: PromiseLike<unknown>) {
  await expect(operation).rejects.toMatchObject({ cause: { code: 'P5501' } });
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Organization migration hold', () => {
  it('keeps authenticated reports readable, hides portal delivery and isolates writes until release', async () => {
    const { orgId, request, customerId } = await shop();
    const other = await shop();
    const [customer] = await admin.select().from(customers).where(eq(customers.id, customerId));
    const [org] = await admin.select().from(organizations).where(eq(organizations.id, orgId));
    const portal = 'public/khata/' + customer?.liveKhataToken;
    const payload = { businessName: 'Second', accountNumber: 'CUS2', termDays: 1 };

    expect(org?.migrationHold).toBe(false);
    expect((await request(portal)).status).toBe(200);
    expect((await request(portal + '/statement.pdf')).status).toBe(200);
    await hold(orgId);

    const response = await request('masters/customers', payload);

    expect(response.status).toBe(409);
    expect(await response.text()).toContain('MIGRATION_HOLD');
    expect((await other.request('masters/customers', payload)).status).toBe(201);
    expect((await request('masters')).status).toBe(200);
    expect((await request('reports/run', { engineId: 'inventory_valuation' })).status).toBe(200);
    expect((await request('reports/export', { engineId: 'inventory_valuation', format: 'csv' })).status).toBe(200);

    for (const suffix of ['', '/statement.pdf', '/export.csv']) {
      expect((await request(portal + suffix)).status).toBe(404);
    }

    const proof = { provider: 'jazzcash', referenceNo: 'TID-HOLD', amountMajor: '50' };

    expect((await request(portal + '/notify-payment', proof)).status).toBe(404);
    expect((await request('public/webhooks/shopify/' + org?.slug, {})).status).toBe(404);
    expect((await request('tax/fiscal-outbox/enqueue', { invoiceId: crypto.randomUUID() })).status).toBe(409);
    await expect(enqueueFiscalInvoiceOutbox(db, { organizationId: orgId, invoiceId: crypto.randomUUID() }))
      .rejects.toMatchObject({ code: 'MIGRATION_HOLD' });

    await withTenantTx(db, orgId, async tx => {
      expect(await tx.select().from(portalPaymentNotifications)).toHaveLength(0);
      expect(await tx.select().from(fiscalOutboxEvents)).toHaveLength(0);
      expect(await tx.select().from(customers)).toHaveLength(1);
    });
    await hold(orgId, false);
    expect((await request('masters/customers', payload)).status).toBe(201);
  });

  it('allows only the database owner to change the hold alone and protects direct writes', async () => {
    const { orgId, customerId } = await shop();
    const toggle = (migrationHold: boolean) => withTenantTx(db, orgId,
      tx => tx.update(organizations).set({ migrationHold }).where(eq(organizations.id, orgId)));

    await blocked(toggle(true));
    await hold(orgId);
    await blocked(toggle(false));
    await blocked(admin.update(organizations).set({ migrationHold: false, name: 'Changed' }).where(eq(organizations.id, orgId)));
    await blocked(admin.delete(organizations).where(eq(organizations.id, orgId)));
    await blocked(admin.delete(customers).where(eq(customers.id, customerId)));
    await blocked(withTenantTx(db, orgId, tx => tx.update(customers).set({ phone: 'test' })));
    await blocked(withTenantTx(db, orgId, tx => tx.insert(portalPaymentNotifications).values({
      organizationId: orgId, customerId, provider: 'cash', referenceNo: 'test', amountMinor: 1n, status: 'submitted',
    })));

    const result = await admin.execute(sql`
      SELECT c.relname FROM pg_class c JOIN pg_attribute a ON c.oid = a.attrelid
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
        AND a.attname = 'organization_id' AND NOT a.attisdropped
        AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid
          AND tgname = 'guard_tenant_migration_hold' AND tgenabled IN ('A','O'))
    `);

    expect(result.rows).toEqual([]);
    await hold(orgId, false);
  });

  it('serializes activation behind an in-flight tenant write', async () => {
    const { orgId } = await shop();

    await withTenantTx(db, orgId, async tx => {
      await tx.update(customers).set({ phone: 'test' });
      await expect(admin.transaction(async owner => {
        await owner.execute(sql`SET LOCAL lock_timeout = '200ms'`);
        await owner.update(organizations).set({ migrationHold: true }).where(eq(organizations.id, orgId));
      })).rejects.toMatchObject({ cause: { code: '55P03' } });
    });
    await hold(orgId);
    await blocked(withTenantTx(db, orgId, tx => tx.update(customers).set({ phone: 'changed' })));
    await hold(orgId, false);
  });

  it('skips held worker enqueues, acknowledges redelivery and suppresses report refreshes', async () => {
    const { orgId } = await shop();
    const other = await shop();
    const schema = 'hold_' + crypto.randomUUID().replaceAll('-', '');
    const boss = new PgBoss({
      schema, connectionString: loadApiConfig().databaseAdminUrl, pollingIntervalSeconds: 0.5, schedule: false,
    });
    const queue = JOB_QUEUES.RECURRENCE_EXECUTE;
    const templates = await admin.insert(recurringTemplates).values([orgId, other.orgId].map(organizationId => ({
      organizationId, name: 'Due', templateType: 'EP', pattern: 'monthly', nextRunDate: today,
      payloadJson: { amountMajor: '4.00' }, remainingOccurrences: 1,
    }))).returning({ id: recurringTemplates.id });
    const data = { organizationId: orgId, templateId: templates[0]?.id, scheduledDate: today };

    await boss.start();

    try {
      await boss.createQueue(queue);
      await boss.createQueue(JOB_QUEUES.RECURRENCE_SCAN);
      await boss.send(queue, data);
      await boss.send(queue, data);
      await hold(orgId);
      await admin.transaction(async scope => {
        await scope.execute(sql`
          CREATE TEMP TABLE recurring_templates ON COMMIT DROP AS SELECT * FROM public.recurring_templates
          WHERE organization_id IN (${orgId}, ${other.orgId})
        `);
        await registerRecurringWorker(boss, scope, db);
        await vi.waitFor(async () => {
          const result = await admin.execute(sql`
            SELECT state, retry_count FROM ${sql.identifier(schema)}.job WHERE name = ${queue}
          `);

          expect(result.rows).toEqual(Array(3).fill({ state: 'completed', retry_count: 0 }));
        }, { timeout: 8000 });
      });
      expect(await withTenantTx(db, orgId, tx => tx.select().from(recurringExecutions))).toHaveLength(0);
      expect(await withTenantTx(db, other.orgId, tx => tx.select().from(recurringExecutions))).toHaveLength(1);
      expect(await buildClosedMonthSnapshots(db, orgId, ['2024-01'])).toEqual({ built: [], skipped: ['2024-01'] });
    } finally {
      await boss.stop({ graceful: true, timeout: 2000 });
      await admin.execute(sql`DROP SCHEMA ${sql.identifier(schema)} CASCADE`);
      await hold(orgId, false);
    }
  }, 20000);
});
