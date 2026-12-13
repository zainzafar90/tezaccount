import { describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '../../app/http-client';
import {
  buildPipelinePriceGuard,
  runFrozenApproveQuote,
  runFrozenPipelineCreate,
  saveOrUpdateQuotationDoc,
  type FrozenPipelineCreate,
  type FrozenQuoteApproval,
} from './quotation-create-guard';

const BASE_DRAFT = {
  docType: 'SO' as const,
  requestApproval: false,
  customerId: '11111111-1111-4111-8111-111111111111',
  docDate: '2026-12-13',
  lines: [{ productId: '22222222-2222-4222-8222-222222222222', qty: 1, unitPriceMajor: '100', itemDiscountPct: 0, taxPct: 0 }],
};

const GUARD_100 = buildPipelinePriceGuard('SO', false, {
  estimatedTotalMinor: 10_000n,
  pricedLines: [{
    productId: '22222222-2222-4222-8222-222222222222',
    businessUnitId: '33333333-3333-4333-8333-333333333333',
    qtyOrdered: '1.0000',
    unitPriceMinor: '10000',
    discountBps: 0,
    taxBps: 0,
    lineTotalMinor: '10000',
  }],
});

describe('quotation-create-guard', () => {
  it('keeps frozen pipeline create key across temporary 403 after an ambiguous failure', async () => {
    const refs = { pending: { current: null as FrozenPipelineCreate | null }, idem: { current: 'so-key-1' } };
    const seenKeys: string[] = [];

    await expect(runFrozenPipelineCreate(refs, BASE_DRAFT, GUARD_100, async (payload) => {
      seenKeys.push(payload.idempotencyKey ?? '');
      throw new Error('network timeout');
    })).rejects.toThrow('network timeout');

    expect(refs.pending.current?.ambiguous).toBe(true);
    expect(refs.idem.current).toBe('so-key-1');

    await expect(runFrozenPipelineCreate(refs, BASE_DRAFT, GUARD_100, async (payload) => {
      seenKeys.push(payload.idempotencyKey ?? '');
      throw new ApiHttpError('forbidden', 403);
    })).rejects.toThrow('forbidden');

    expect(refs.pending.current?.ambiguous).toBe(true);
    expect(refs.idem.current).toBe('so-key-1');

    const res = await runFrozenPipelineCreate(refs, BASE_DRAFT, GUARD_100, async (payload) => {
      seenKeys.push(payload.idempotencyKey ?? '');

      return { id: 'so-1' };
    });

    expect(res).toEqual({ id: 'so-1' });
    expect(seenKeys).toEqual(['so-key-1', 'so-key-1', 'so-key-1']);
    expect(refs.pending.current).toBeNull();
    expect(refs.idem.current).not.toBe('so-key-1');
  });

  it('resumes Q1 approval with the same idempotencyKey instead of creating Q2', async () => {
    const pendingApproveRef = { current: null as FrozenQuoteApproval | null };
    const resolveTarget = vi.fn(async () => ({
      quoteId: 'q-1',
      version: 1,
      payload: { expectedVersion: 1, invoiceDate: '2026-12-13', idempotencyKey: 'app-key-1' },
    }));
    const seenApprove: Array<{ quoteId: string; key: string }> = [];

    await expect(runFrozenApproveQuote(pendingApproveRef, resolveTarget, async (vars) => {
      seenApprove.push({ quoteId: vars.quoteId, key: vars.payload.idempotencyKey ?? '' });
      throw new Error('gateway drop');
    })).rejects.toThrow('gateway drop');

    await expect(runFrozenApproveQuote(pendingApproveRef, resolveTarget, async (vars) => {
      seenApprove.push({ quoteId: vars.quoteId, key: vars.payload.idempotencyKey ?? '' });
      throw new ApiHttpError('forbidden', 403);
    })).rejects.toThrow('forbidden');

    const ok = await runFrozenApproveQuote(pendingApproveRef, resolveTarget, async (vars) => {
      seenApprove.push({ quoteId: vars.quoteId, key: vars.payload.idempotencyKey ?? '' });

      return { invoice: { id: 'inv-1' } };
    });

    expect(ok).toEqual({ invoice: { id: 'inv-1' } });
    expect(resolveTarget).toHaveBeenCalledTimes(1);
    expect(seenApprove).toEqual([
      { quoteId: 'q-1', key: 'app-key-1' },
      { quoteId: 'q-1', key: 'app-key-1' },
      { quoteId: 'q-1', key: 'app-key-1' },
    ]);
    expect(pendingApproveRef.current).toBeNull();
  });

  it('updates newly created SQ instead of minting duplicate Q2 after definitive approve failure', async () => {
    const savedQuoteRef = { current: null as { id: string; version: number; docType: 'SQ' | 'SO' } | null };
    const pendingCreateRef = { current: null as FrozenPipelineCreate | null };
    const idemRef = { current: 'sq-key-1' };
    const create = vi.fn(async () => ({ id: 'q-1', version: 1 }));
    const update = vi.fn(async (id: string, expectedVersion: number) => ({ id, version: expectedVersion + 1 }));
    const sqDraft = { ...BASE_DRAFT, docType: 'SQ' as const };

    const first = await saveOrUpdateQuotationDoc({
      existing: null, docType: 'SQ', savedQuoteRef, pendingCreateRef, idemRef,
      createDraft: sqDraft, priceGuard: {}, update, create,
    });
    const second = await saveOrUpdateQuotationDoc({
      existing: null, docType: 'SQ', savedQuoteRef, pendingCreateRef, idemRef,
      createDraft: sqDraft, priceGuard: {}, update, create,
    });

    expect(first).toEqual({ id: 'q-1', version: 1 });
    expect(second).toEqual({ id: 'q-1', version: 2 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith('q-1', 1);
    await expect(saveOrUpdateQuotationDoc({
      existing: null, docType: 'SO', savedQuoteRef, pendingCreateRef, idemRef,
      createDraft: BASE_DRAFT, priceGuard: GUARD_100, update, create,
    })).rejects.toThrow('different document type');
  });

  it('releases frozen create on 412 after transport drop and releases approval on 409 INVALID_ORDER_INVOICE_DATE', async () => {
    const refs = { pending: { current: null as FrozenPipelineCreate | null }, idem: { current: 'so-412-1' } };

    await expect(runFrozenPipelineCreate(refs, BASE_DRAFT, GUARD_100, async () => {
      throw new Error('socket closed');
    })).rejects.toThrow('socket closed');
    expect(refs.pending.current?.ambiguous).toBe(true);

    await expect(runFrozenPipelineCreate(refs, BASE_DRAFT, GUARD_100, async () => {
      throw new ApiHttpError('price changed', 412, undefined, undefined, 'PIPELINE_PRICE_CHANGED');
    })).rejects.toThrow('price changed');
    expect(refs.pending.current).toBeNull();
    expect(refs.idem.current).not.toBe('so-412-1');

    const pendingApproveRef = { current: null as FrozenQuoteApproval | null };
    const resolveTarget = vi.fn(async () => ({
      quoteId: 'q-date',
      version: 1,
      payload: { expectedVersion: 1, invoiceDate: '2026-12-13', idempotencyKey: 'apr-date-1' },
    }));

    await expect(runFrozenApproveQuote(pendingApproveRef, resolveTarget, async () => {
      throw new ApiHttpError('in progress', 409, undefined, undefined, 'IDEMPOTENCY_IN_PROGRESS');
    })).rejects.toThrow('in progress');
    expect(pendingApproveRef.current?.ambiguous).toBe(true);

    await expect(runFrozenApproveQuote(pendingApproveRef, resolveTarget, async () => {
      throw new ApiHttpError('hold', 409, undefined, undefined, 'MIGRATION_HOLD');
    })).rejects.toThrow('hold');
    expect(pendingApproveRef.current?.ambiguous).toBe(true);

    await expect(runFrozenApproveQuote(pendingApproveRef, resolveTarget, async () => {
      throw new ApiHttpError('invoice precedes quotation', 409, undefined, undefined, 'INVALID_ORDER_INVOICE_DATE');
    })).rejects.toThrow('invoice precedes quotation');
    expect(pendingApproveRef.current).toBeNull();
  });
});
