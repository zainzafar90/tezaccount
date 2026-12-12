import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { fxReviewRequests, fxRevaluations, orgMemberPolicies, withTenantTx } from '@tezaccount/db';
import type { FxPartyPreview } from '@tezaccount/shared';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { dates, fxFixture } from './fx-party.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Party FX boundaries', () => {
  it.each([
    ['JPY', '-2771500', -2771500],
    ['KWD', '25700.000', 25700],
  ] as const)('uses %s precision on both preview and posted vouchers', async (baseCurrency, exact, decimal) => {
    const { ar, preview, send } = await fxFixture(baseCurrency);
    const projected = await preview(ar);

    expect(projected.rows.map(row => row.gainLoss)).toEqual([exact, exact]);

    const response = await send('party/submit', { selection: ar, fingerprint: projected.fingerprint });

    expect(response.status, await response.clone().text()).toBe(201);
    expect(await response.json()).toMatchObject({ batch: { entries: [{ gainLoss: decimal }, { gainLoss: decimal }] } });
  });

  it('blocks stale previews and cross-Organization selections or decisions and records rejection once', async () => {
    const { orgId, db, ar, send, decide, preview, client, owner } = await fxFixture();
    const other = await fxFixture();
    const before = await preview(ar);
    const hidden = client(owner, { fx_revaluation: ['view', 'approve'] });

    expect((await hidden('party/preview', ar)).status).toBe(403);
    expect((await other.send('party/preview', ar)).status).toBe(409);
    expect((await send('party/preview', { ...ar, partyIds: [...ar.partyIds, ar.partyIds[0]] })).status).toBe(400);
    expect((await send('party/policy', { partyType: 'customer', previousMode: 'post', mode: 'approval' })).status).toBe(200);
    expect((await send('party/submit', { selection: ar, fingerprint: before.fingerprint })).status).toBe(409);

    const projected = await preview(ar);
    const response = await send('party/submit', { selection: ar, fingerprint: projected.fingerprint });
    const { id } = await response.json() as { id: string };
    const approve = { decision: 'approve', id };

    expect((await other.decide('party/decide', approve)).status).toBe(404);
    expect((await hidden('party/decide', approve)).status).toBe(403);

    await withTenantTx(db, orgId, tx => tx.update(orgMemberPolicies)
      .set({ lockMode: 'fixed_date', fixedLockDate: ar.revaluationDate }).where(eq(orgMemberPolicies.userId, owner)));

    expect((await decide('party/decide', approve)).status).toBe(400);
    expect((await send('party/policy', { partyType: 'customer', previousMode: 'approval', mode: 'preview' })).status).toBe(200);
    expect((await decide('party/decide', approve)).status).toBe(409);
    expect((await decide('party/decide', { id, decision: 'reject', reason: 'Period is locked' })).status).toBe(201);
    expect(await withTenantTx(db, orgId, tx => tx.select().from(fxReviewRequests))).toMatchObject([
      { status: 'rejected', reason: 'Period is locked' },
    ]);
    expect(await withTenantTx(db, orgId, tx => tx.select().from(fxRevaluations))).toHaveLength(0);
  });

  it('blocks direct account revaluation for both party controls', async () => {
    const { send } = await fxFixture();

    for (const accountCode of [NOMINAL_CODES.TRADE_CREDITORS, NOMINAL_CODES.DEBTORS]) {
      const response = await send('revalue', {
        revaluationDate: dates.revaluationDate, accountCode, currencyCode: 'USD', foreignBalanceMajor: '100', closingRate: '285',
      });

      expect(response.status, await response.text()).toBe(404);
    }
  });

  it('prevents overlapping adjustments from reversing into a different period', async () => {
    const { send, ap, ar, preview } = await fxFixture();
    const selection = { ...ap, reversalDate: '2026-04-04' };
    const projected = await preview(selection);

    expect((await send('party/submit', { selection, fingerprint: projected.fingerprint })).status).toBe(201);

    const overlap = { revaluationDate: '2026-04-02', reversalDate: '2026-04-05', closingRates: { USD: '286' } };

    expect((await send('party/preview', { ...ap, ...overlap })).status).toBe(409);
    expect((await send('month-end-preview', overlap)).status).toBe(409);
    expect((await send('party/preview', { ...ar, ...overlap })).status).toBe(200);
    expect((await preview({ ...ap, ...overlap, revaluationDate: selection.reversalDate })).rows).toHaveLength(1);
  });

  it('requires a fresh automatic rate and the reviewed amount on a month-end batch', async () => {
    const { send } = await fxFixture();
    const payload = { ...dates, closingRates: {} };
    const rate = { currencyCode: 'USD', effectiveDate: dates.revaluationDate, rateToBase: '285' };

    expect((await send('rates', { ...rate, effectiveDate: dates.reversalDate })).status).toBe(201);
    expect((await send('month-end-preview', payload)).status).toBe(400);
    expect((await send('rates', rate)).status).toBe(201);
    expect((await send('revalue-month-end', payload)).status).toBe(409);

    const prior = await (await send('month-end-preview', payload)).json() as FxPartyPreview;

    expect(prior.rows).toMatchObject([{ gainLoss: '-1000.00' }]);
    expect((await send('rates', { ...rate, rateToBase: '280.015' })).status).toBe(201);
    expect((await send('revalue-month-end', { ...payload, fingerprint: prior.fingerprint })).status).toBe(409);

    const current = await (await send('month-end-preview', payload)).json() as FxPartyPreview;

    expect(current.rows).toMatchObject([{ gainLoss: '-3.00' }]);
    expect((await send('revalue-month-end', { ...payload, fingerprint: current.fingerprint })).status).toBe(201);
  });
});
