import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDb, messageCredits, messageTariffs, outboundMessages, withTenantTx } from '@tezaccount/db';
import { defaultMessagingPreferences, type MessagingCenter } from '@tezaccount/shared';
import { createApp } from '../app.js';
import { loadApiConfig } from '../config/env.js';
import { todayIsoDate } from '../infra/tenant-context.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';

const config = loadApiConfig();
const adminDb = createDb(config.databaseAdminUrl);
const db = createDb(config.databaseUrl);
const testAuthority = crypto.randomUUID();
const path = '/api/platform/messaging';
const today = todayIsoDate();
const pack = { code: 'Basic', credits: 100, priceMinor: '15123', validDays: 60 };
const profile = { ...defaultMessagingPreferences, preferred: 'managed', fallback: 'personal' };
const usage = { channel: 'sms', route: 'managed', kind: 'hold', termsVersion: 1, units: 6 };
const allowance = { channel: 'sms', kind: 'allowance', termsVersion: 1, month: today.slice(0, 7) };

async function fixture() {
  vi.stubEnv('BILLING_ADMIN_SECRET', testAuthority);

  const slug = 'msg-' + crypto.randomUUID().slice(0, 12);
  const { org } = await bootstrapTenantOrg(adminDb, { name: slug, slug });
  const actorId = await ensureOrgOwnerUser(adminDb, org.id, slug + '@example.test');
  const session = { organizationId: org.id, actorId, actorRole: 'owner' as const, canOverrideWarranty: true, isOrgAdmin: true };
  const app = createApp({ db, adminDb, nodeEnv: 'test', resolveSession: async () => session });
  const request = (url: string, body?: object, key: string = crypto.randomUUID(), billing = true) => app.request(url, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
      ...key ? { 'Idempotency-Key': key } : {},
      ...billing ? { 'X-Billing-Admin-Token': testAuthority } : {},
    },
  });
  const center = async () => (await request(path)).json() as Promise<MessagingCenter>;
  const state = await center();
  const terms = {
    channel: 'sms', version: 0, terms: {
      planCode: state.planCode, currency: state.currency, monthly: 10, rolloverMonths: 1, packages: [pack], postpaid: null,
    },
  };
  const record = (input: object, reference = crypto.randomUUID() as string, key?: string) =>
    request(path + '/entries', { ...input, reference }, key);

  return { orgId: org.id, session, request, center, terms, record };
}

async function ok(response: Response) {
  const body = await response.json();

  expect(response.status, JSON.stringify(body)).toBe(200);

  return body;
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Private message packages on PostgreSQL', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('keeps routing local and requires both verified administrators for financial evidence', async () => {
    const { request, orgId, session, terms, center } = await fixture();
    const prefs = { version: 0, preferences: profile };
    const connector = { provider: 'sms', displayName: 'Disabled', enabled: false, config: { custom: true } };

    expect((await request('/api/platform/integrations', connector)).status).toBe(409);

    expect(await center()).toMatchObject({ preferences: defaultMessagingPreferences, version: 0 });
    expect((await request(path + '/terms', terms, undefined, false)).status).toBe(403);
    expect((await request(path + '/entries', { ...allowance, reference: 'july' }, undefined, false)).status).toBe(403);
    expect((await request(path + '/preferences', prefs, '')).status).toBe(400);
    expect((await request(path + '/preferences', { ...prefs, organizationId: crypto.randomUUID() })).status).toBe(400);
    expect((await request(path + '/preferences', { ...prefs, preferences: { ...profile, fallback: 'managed' } })).status).toBe(400);
    expect(await ok(await request(path + '/preferences', prefs))).toMatchObject({ version: 1 });
    expect((await request(path + '/preferences', prefs)).status).toBe(409);
    expect((await request('/api/platform/messages', { channel: 'sms', recipient: 'LOCAL', body: 'sample' })).status).toBe(409);
    expect(await withTenantTx(db, orgId, tx => tx.select().from(outboundMessages))).toHaveLength(0);

    session.isOrgAdmin = false;

    expect((await request(path)).status).toBe(403);
    expect((await request(path + '/preferences', prefs)).status).toBe(403);
    expect((await request(path + '/terms', terms)).status).toBe(403);
  });

  it('allocates expiring credits first, keeps separate wallets and enforces limits under contention', async () => {
    const { request, terms, record, center, orgId } = await fixture();

    await ok(await request(path + '/terms', terms));
    await ok(await request(path + '/terms', { ...terms, channel: 'whatsapp' }));
    expect((await record(usage)).status).toBe(409);

    const settings = { ...profile, sms: { threshold: 5, automaticPack: pack.code, postpaid: false } };

    await ok(await request(path + '/preferences', { version: 2, preferences: settings }));
    expect((await record({ ...usage, outcome: 'simulated' })).status).toBe(400);
    expect((await record({ ...usage, route: 'whatsapp' })).status).toBe(409);
    await ok(await record({ ...usage, route: 'personal' }));
    await ok(await record(allowance));
    expect((await record(allowance)).status).toBe(409);
    await ok(await record({ ...allowance, channel: 'whatsapp' }));

    const twins = await Promise.all([record(usage, 'first', 'usage-key'), record(usage, 'first', 'usage-key')]);

    expect((await Promise.all(twins.map(ok))).map(row => row.replayed).sort()).toEqual([false, true]);
    expect((await record({ ...usage, units: 1 }, 'first', 'usage-key')).status).toBe(409);
    expect((await record(usage, 'first')).status).toBe(409);
    expect((await center()).wallets).toMatchObject({ sms: { balance: 4, suggestedPack: 'Basic' }, whatsapp: { balance: 10 } });

    const results = await Promise.all([record({ ...usage, units: 3 }), record({ ...usage, units: 3 })]);

    expect(results.map(r => r.status).sort()).toEqual([200, 409]);

    const purchase = { kind: 'prepaid', paidOn: today, code: pack.code, paidMinor: pack.priceMinor, channel: 'sms', termsVersion: 1 };

    expect((await record({ ...purchase, paidMinor: '999' })).status).toBe(400);
    await ok(await record(purchase));
    await ok(await record({ kind: 'promotion', channel: 'sms', termsVersion: 1, units: 8, validDays: 1 }));
    await ok(await record(usage));
    expect((await center()).wallets.sms.expiring[0]?.units).toBe(2);
    await ok(await record({ kind: 'debit', channel: 'sms', termsVersion: 1, units: 2 }));
    expect((await center()).wallets.sms.balance).toBe(101);

    const other = await fixture();

    expect(await withTenantTx(db, other.orgId, tx => tx.select().from(messageCredits))).toHaveLength(0);
    expect((await other.center()).wallets.sms.balance).toBe(0);
    expect((await ok(await request(path + '/history?channel=sms'))).rows).toHaveLength(8);
    await expect(withTenantTx(db, orgId, tx => tx.delete(messageCredits))).rejects.toThrow();
    await expect(withTenantTx(db, orgId, tx => tx.update(messageTariffs).set({ version: 42 }))).rejects.toThrow();
  });

  it('charges only confirmed usage beyond credits to the monthly enterprise limit and resets consent on repricing', async () => {
    const { request, terms, record, center } = await fixture();
    const planCode = 'enterprise_all_unlocked';

    await ok(await request('/api/platform/plan', { planCode, billingCycle: 'monthly' }));

    const tariff = { ...terms, terms: { ...terms.terms, planCode, postpaid: { monthlyLimit: 4, unitPriceMinor: '102' } } };

    await ok(await request(path + '/terms', tariff));
    await ok(await record(allowance));

    const preferences = { ...profile, sms: { ...profile.sms, postpaid: true } };

    await ok(await request(path + '/preferences', { version: 1, preferences }));
    expect(await ok(await record({ ...usage, units: 13 }, 'enterprise'))).toMatchObject({ postpaid: 3, amountMinor: '306', balance: 0 });
    expect((await record(usage)).status).toBe(409);
    await ok(await request(path + '/terms', { ...tariff, version: 1, terms: { ...tariff.terms, monthly: 25 } }));
    expect((await center()).preferences.sms.postpaid).toBe(true);
    const price = { ...tariff.terms.postpaid, unitPriceMinor: '120' };

    await ok(await request(path + '/terms', { ...tariff, version: 2, terms: { ...tariff.terms, postpaid: price } }));
    expect((await center()).preferences.sms.postpaid).toBe(false);
    expect((await record({ ...usage, units: 1, termsVersion: 3 })).status).toBe(409);
    expect((await center()).wallets.sms.postpaidHeld).toBe(3);
    await ok(await record({ kind: 'resolve', channel: 'sms', outcome: 'delivered' }, 'enterprise'));
    expect((await center()).wallets.sms.postpaidUsed).toBe(3);
  });

  it('resolves receipts under original terms after disabling a route and keeps prepaid units across plans', async () => {
    const { request, terms, record, center, orgId } = await fixture();
    const outcome = { kind: 'resolve', channel: 'sms', outcome: 'failed' };

    await ok(await request(path + '/terms', terms));
    await ok(await request(path + '/preferences', { version: 1, preferences: profile }));
    await ok(await record({ kind: 'prepaid', paidOn: today, code: pack.code, paidMinor: pack.priceMinor, channel: 'sms', termsVersion: 1 }));
    await ok(await record(usage, 'first'));
    await ok(await record(usage, 'second'));
    await ok(await request(path + '/preferences', { version: 2, preferences: defaultMessagingPreferences }));
    await ok(await request('/api/platform/plan', { planCode: 'prime', billingCycle: 'monthly' }));
    await ok(await record({ ...outcome, outcome: 'delivered' }, 'first'));
    await ok(await record(outcome, 'second'));
    expect((await record(outcome, 'first')).status).toBeGreaterThanOrEqual(400);
    expect((await record(outcome, 'second')).status).toBeGreaterThanOrEqual(400);
    expect((await center()).wallets.sms).toMatchObject({ held: 0, balance: 94, terms: null });
    await ok(await request(path + '/preferences', { version: 3, preferences: profile }));
    await ok(await record(usage));
    expect((await center()).wallets.sms.balance).toBe(88);
    expect((await record(allowance)).status).toBe(409);
    expect(await withTenantTx(db, orgId, tx => tx.select().from(outboundMessages))).toHaveLength(0);
  });

  it('keeps unresolved commitments in the enterprise cap over a Karachi month boundary', async () => {
    const { request, terms, record, center } = await fixture();
    const planCode = 'enterprise_all_unlocked';

    await ok(await request('/api/platform/plan', { planCode, billingCycle: 'monthly' }));
    await ok(await request(path + '/terms', {
      ...terms, terms: { ...terms.terms, planCode, postpaid: { monthlyLimit: 10, unitPriceMinor: '12' } },
    }));
    await ok(await request(path + '/preferences', {
      version: 1, preferences: { ...profile, sms: { ...profile.sms, postpaid: true } },
    }));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-30T18:59:00Z'));
    await ok(await record(usage, 'end'));
    vi.setSystemTime(new Date('2026-11-30T19:01:00Z'));
    expect((await record(usage)).status).toBe(409);
    await ok(await record({ kind: 'resolve', channel: 'sms', outcome: 'delivered' }, 'end'));
    expect((await center()).wallets.sms).toMatchObject({ postpaidUsed: 6, postpaidHeld: 0 });
    expect((await record(usage)).status).toBe(409);
  });

  it('honors verified prior package terms and expires credits from the payment date', async () => {
    const { request, terms, record, center } = await fixture();
    const receipt = { kind: 'prepaid', paidOn: today, code: pack.code, paidMinor: pack.priceMinor, channel: 'sms', termsVersion: 1 };
    const changed = { ...terms.terms, packages: [{ ...pack, credits: 150, priceMinor: '20000' }] };

    await ok(await request(path + '/terms', terms));
    await ok(await request(path + '/terms', { ...terms, version: 1, terms: changed }));
    expect((await record({ ...receipt, paidOn: '2000-01-01' })).status).toBe(409);
    expect((await record({ ...receipt, termsVersion: 2 })).status).toBe(400);
    await ok(await record(receipt));
    expect((await center()).wallets.sms.balance).toBe(100);
  });
});
