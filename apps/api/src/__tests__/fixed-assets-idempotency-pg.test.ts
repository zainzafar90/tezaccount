import { describe, expect, it } from 'vitest';
import { createDb } from '@tezaccount/db';
import { createFixedAssetSchema } from '@tezaccount/shared';
import { todayIsoDate } from '../infra/tenant-context.js';
import { disposeFixedAsset } from '../modules/fixed-assets/disposal.service.js';
import { registerFixedAsset, runMonthlyDepreciation } from '../modules/fixed-assets/fixed-asset.service.js';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';

const ADMIN_URL = process.env.DATABASE_ADMIN_URL ?? 'postgresql://tezaccount_admin@127.0.0.1:5435/tezaccount';
const APP_URL = process.env.DATABASE_URL ?? 'postgresql://tezaccount_app:tezaccount_app_dev@127.0.0.1:5435/tezaccount';
const PAYLOAD_MISMATCH = { statusCode: 409, code: 'IDEMPOTENCY_PAYLOAD_MISMATCH' };

describe.skipIf(!process.env.RUN_PG_TESTS)('Fixed Assets depreciation and disposal idempotency', () => {
  const adminDb = createDb(ADMIN_URL);
  const appDb = createDb(APP_URL);

  async function setupAsset(label: string) {
    const suffix = `${label}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const today = todayIsoDate();
    const tenant = await bootstrapTenantOrg(adminDb, { name: `AssetIdem ${suffix}`, slug: `fa-idem-${suffix}` });
    const actorId = await ensureOrgOwnerUser(adminDb, tenant.org.id, `fa-idem-${suffix}@tezaccount.pk`);
    const assetInput = createFixedAssetSchema.parse({
      assetCode: 'FA-IDEM-01',
      name: 'Idempotency Test Rig',
      acquisitionDate: today,
      costMajor: 120000,
      salvageMajor: 20000,
      usefulLifeMonths: 10,
      depreciationMethod: 'slm',
      fundingAccountCode: NOMINAL_CODES.CURRENT_BANK,
      capitalizeInLedger: true,
    });
    const { asset } = await registerFixedAsset(appDb, { ...assetInput, organizationId: tenant.org.id, actorId });

    return { organizationId: tenant.org.id, actorId, assetId: asset.id, today, periodYm: today.slice(0, 7) };
  }

  it('replays a depreciation run for the same key and payload', async () => {
    const ctx = await setupAsset('dep-replay');
    const input = { organizationId: ctx.organizationId, actorId: ctx.actorId, periodYm: ctx.periodYm, runDate: ctx.today, idempotencyKey: `dep-${ctx.assetId}` };
    const first = await runMonthlyDepreciation(appDb, input);
    const retry = await runMonthlyDepreciation(appDb, input);

    expect(first.processedCount).toBe(1);
    expect(retry.processedCount).toBe(1);
    expect(retry.runs[0]?.voucherNo).toBe(first.runs[0]?.voucherNo);
    expect(retry).toEqual(first);
  });

  it('rejects a depreciation retry with the same key and a different payload', async () => {
    const ctx = await setupAsset('dep-conflict');
    const key = `dep-conflict-${ctx.assetId}`;

    await runMonthlyDepreciation(appDb, { organizationId: ctx.organizationId, periodYm: ctx.periodYm, runDate: ctx.today, idempotencyKey: key });

    await expect(
      runMonthlyDepreciation(appDb, { organizationId: ctx.organizationId, periodYm: ctx.periodYm, runDate: ctx.today, fixedAssetId: ctx.assetId, idempotencyKey: key })
    ).rejects.toMatchObject(PAYLOAD_MISMATCH);
  });

  it('checks payload mismatch before future-period validation on a reused key', async () => {
    const ctx = await setupAsset('dep-precedence');
    const key = `dep-precedence-${ctx.assetId}`;

    await runMonthlyDepreciation(appDb, { organizationId: ctx.organizationId, periodYm: ctx.periodYm, runDate: ctx.today, idempotencyKey: key });

    await expect(
      runMonthlyDepreciation(appDb, { organizationId: ctx.organizationId, periodYm: '2026-12', runDate: '2026-11-30', idempotencyKey: key })
    ).rejects.toMatchObject(PAYLOAD_MISMATCH);
  });

  it('replays a disposal for the same key and payload', async () => {
    const ctx = await setupAsset('disp-replay');
    const input = {
      organizationId: ctx.organizationId,
      actorId: ctx.actorId,
      fixedAssetId: ctx.assetId,
      disposalDate: ctx.today,
      proceedsMajor: 115000,
      idempotencyKey: `disp-${ctx.assetId}`,
    };
    const first = await disposeFixedAsset(appDb, input);
    const retry = await disposeFixedAsset(appDb, input);

    expect(first.asset.status).toBe('disposed');
    expect(retry).toEqual(first);
  });

  it('rejects a disposal retry with the same key and a different payload', async () => {
    const ctx = await setupAsset('disp-conflict');
    const base = { organizationId: ctx.organizationId, fixedAssetId: ctx.assetId, disposalDate: ctx.today, idempotencyKey: `disp-conflict-${ctx.assetId}` };

    await disposeFixedAsset(appDb, { ...base, proceedsMajor: 115000 });

    await expect(disposeFixedAsset(appDb, { ...base, proceedsMajor: 1000 })).rejects.toMatchObject(PAYLOAD_MISMATCH);
  });
});
