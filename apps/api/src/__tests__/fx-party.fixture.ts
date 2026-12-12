import { eq } from 'drizzle-orm';
import { expect } from 'vitest';
import { createDb, customers, organizations, suppliers, withTenantTx } from '@tezaccount/db';
import type { FxPartyPreview } from '@tezaccount/shared';
import { createApp } from '../app.js';
import { loadApiConfig } from '../config/env.js';
import { resolveTenantDefaultsTx } from '../infra/tenant-context.js';
import { postJournalInTx } from '../modules/ledger/journal-writer.js';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';

export const dates = { revaluationDate: '2026-03-31', reversalDate: '2026-04-01', closingRates: { USD: '285.00000001' } };

export async function fxFixture(baseCurrency = 'PKR') {
  const config = loadApiConfig();
  const db = createDb(config.databaseUrl);
  const adminDb = createDb(config.databaseAdminUrl);
  const key = crypto.randomUUID();
  const initialRate: Record<string, string> = { PKR: '280', JPY: '28000', KWD: '28' };
  const { org } = await bootstrapTenantOrg(adminDb, { slug: key, name: 'Party FX' });
  await adminDb.update(organizations).set({ baseCurrency }).where(eq(organizations.id, org.id));

  const owner = await ensureOrgOwnerUser(adminDb, org.id, key + '@test.local');
  const reviewer = await ensureOrgOwnerUser(adminDb, org.id, 'review-' + key + '@test.local');
  const client = (actorId: string, permissions?: Record<string, string[]>) => {
    const app = createApp({
      db, adminDb, nodeEnv: 'test', resolveSession: async () => ({
        actorId, organizationId: org.id, actorRole: permissions ? 'clerk' : 'owner',
        canOverrideWarranty: false, isOrgAdmin: !permissions, permissions,
      }),
    });

    return async (path: string, payload?: unknown, token: string = crypto.randomUUID()) => {
      let method = payload ? 'POST' : 'GET';

      if (path === 'party/policy') {
        method = 'PATCH';
      }

      return app.request('/api/fx/' + path, {
        method, headers: { 'Content-Type': 'application/json', 'Idempotency-Key': token }, body: JSON.stringify(payload),
      });
    };
  };
  const ids = await withTenantTx(db, org.id, async tx => {
    const { branchId } = await resolveTenantDefaultsTx(tx, org.id);
    const organizationId = org.id;
    const [one, two] = await tx.insert(customers).values(['Desk', 'Mall'].map(businessName => ({
      organizationId, accountNumber: businessName, businessName, currencyCode: 'USD',
    }))).returning();
    const [shop] = await tx.insert(suppliers).values({
      organizationId, accountNumber: 'Shop', businessName: 'Shop',
    }).returning();

    if (!one || !two || !shop) {
      throw new Error('Expected two Customers and one Supplier');
    }

    for (const row of [one, two]) {
      const fx = { currencyCode: 'USD', exchangeRate: initialRate[baseCurrency] };

      await postJournalInTx(tx, {
        organizationId, branchId, actorId: owner, voucherType: 'JN', entryDate: '2026-03-30',
        lines: [
          {
            ...fx, accountCode: NOMINAL_CODES.DEBTORS, partyType: 'customer', partyId: row.id,
            debitTxnMinor: 10000n, creditTxnMinor: 0n, debitBaseMinor: 2800000n, creditBaseMinor: 0n,
          },
          {
            ...fx, accountCode: NOMINAL_CODES.TRADE_CREDITORS, partyType: 'supplier', partyId: shop.id,
            debitTxnMinor: 0n, creditTxnMinor: 10000n, debitBaseMinor: 0n, creditBaseMinor: 2800000n,
          },
        ],
      });
    }

    return { customerIds: [one.id, two.id], supplierId: shop.id };
  });
  const ar = { ...dates, partyType: 'customer', partyIds: ids.customerIds };
  const ap = { ...dates, partyType: 'supplier', partyIds: [ids.supplierId] };
  const send = client(owner);
  const preview = async (selection: unknown) => {
    const response = await send('party/preview', selection);

    expect(response.status, await response.clone().text()).toBe(200);

    return response.json() as Promise<FxPartyPreview>;
  };
  const decide = client(reviewer, { cost_visibility: ['view'], fx_revaluation: ['view', 'approve'] });

  return { db, send, decide, preview, orgId: org.id, client, owner, ar, ap };
}
