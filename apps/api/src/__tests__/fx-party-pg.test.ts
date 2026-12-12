import { eq, inArray } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { fxReviewRequests, fxRevaluations, journalEntries, journalLines, withTenantTx } from '@tezaccount/db';
import { dates, fxFixture } from './fx-party.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Selected party FX revaluation', () => {
  it('posts only selected Debtors and opposite dated effects under concurrent submission', async () => {
    const { db, orgId, ar, send, preview } = await fxFixture();
    const selection = { ...ar, partyIds: ar.partyIds.slice(0, 1) };
    const result = await preview(selection);

    expect(result.mode).toBe('post');
    expect(result.rows).toMatchObject([{
      partyId: ar.partyIds[0], foreignBalance: '100.00', historicalBase: '28000.00',
      closingBase: '28500.00', gainLoss: '500.00', closingRate: '285.00000001',
    }]);

    const payload = { selection, fingerprint: result.fingerprint };
    const submissions = await Promise.all([send('party/submit', payload, 'once'), send('party/submit', payload, 'once')]);

    for (const res of submissions) {
      expect(res.status, await res.clone().text()).toBe(201);
    }

    expect((await send('party/submit', payload)).status).toBe(409);
    expect((await send('party/submit', { ...payload, selection: ar }, 'once')).status).toBe(409);
    expect((await preview(ar)).rows.map(r => r.gainLoss).sort()).toEqual(['0.00', '500.00']);
    expect((await preview({ ...ar, revaluationDate: dates.reversalDate, reversalDate: '2026-04-02' })).rows.map(r => r.gainLoss))
      .toEqual(['500.00', '500.00']);

    await withTenantTx(db, orgId, async tx => {
      const values = await tx.select().from(fxRevaluations);

      expect(values).toMatchObject([{ revaluationKind: 'ar_control', gainLossMinor: 50000n, partyId: ar.partyIds[0] }]);

      const pair = await tx.select().from(journalEntries).where(eq(journalEntries.voucherType, 'FXR')).orderBy(journalEntries.entryDate);
      const lines = await tx.select().from(journalLines).where(inArray(journalLines.journalEntryId, pair.map(r => r.id)));

      expect(pair.map(r => r.entryDate)).toEqual([dates.revaluationDate, dates.reversalDate]);
      expect(lines.filter(r => r.partyType === 'customer')).toHaveLength(2);
      expect(lines.filter(r => r.partyType === 'customer').every(r => r.debitTxnMinor === 0n && r.creditTxnMinor === 0n)).toBe(true);
    });
  });

  it('keeps Supplier approval independent of Customer preview and the legacy batch', async () => {
    const { db, orgId, ar, ap, send, decide, preview, client, owner } = await fxFixture();
    const limited = client(owner, { fx_revaluation: ['view'], cost_visibility: ['view'] });
    const policy = { partyType: 'supplier', previousMode: 'post', mode: 'approval' };

    expect((await limited('party/policy', policy)).status).toBe(403);
    expect((await send('party/policy', policy)).status).toBe(200);
    expect((await send('party/policy', policy)).status).toBe(409);
    expect((await send('party/policy', { ...policy, partyType: 'customer', mode: 'preview' })).status).toBe(200);
    expect((await send('revalue-month-end', dates)).status).toBe(403);
    expect((await send('revalue-month-end', { ...dates, bankAndLcOnly: true })).status).toBe(201);

    const view = await preview(ar);

    expect(view.mode).toBe('preview');
    expect((await send('party/submit', { selection: ar, fingerprint: view.fingerprint })).status).toBe(403);

    const proposal = await preview(ap);
    const payload = { selection: ap, fingerprint: proposal.fingerprint };

    expect(proposal.rows).toMatchObject([{ foreignBalance: '-200.00', gainLoss: '-1000.00' }]);
    expect((await limited('party/submit', payload)).status).toBe(403);

    const request = await send('party/submit', payload);
    const { id, status } = await request.json() as { id: string; status: string };
    const decision = { decision: 'approve', id };

    expect(status).toBe('pending');
    expect((await send('party/submit', payload)).status).toBe(409);
    expect((await send('party/decide', decision)).status).toBe(403);
    expect((await limited('party/decide', decision)).status).toBe(403);
    expect((await decide('party/decide', { decision: 'reject', id, reason: ' ' })).status).toBe(400);
    expect((await withTenantTx(db, orgId, tx => tx.select().from(fxRevaluations)))).toHaveLength(0);

    const attempts = await Promise.all([decide('party/decide', decision), decide('party/decide', decision)]);

    expect(attempts.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await withTenantTx(db, orgId, tx => tx.select().from(fxRevaluations))).toMatchObject([{ gainLossMinor: -100000n }]);
    await expect(withTenantTx(db, orgId, tx => tx.update(fxReviewRequests).set({ status: 'pending' }))).rejects.toThrow();
  });
});
