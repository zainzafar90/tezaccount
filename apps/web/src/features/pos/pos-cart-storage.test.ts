import { beforeEach, describe, expect, it } from 'vitest';
import { ApiHttpError } from '../../app/http-client';
import { stubBrowserStorage } from './pos-memory-storage';
import { hasInvalidPosLineDrafts } from './pos-cart-lines';
import { EMPTY_POS_DRAFT, loadPosCart, newSaleDraft, reconcileRestoredPosCart, reuseOrCreateClientOfflineId, savePosCart, type PersistedPosCart } from './pos-cart-storage';
import { isDefinitivePosClientError } from './pos-checkout-payload';

const cart = [{ productId: 'p', name: 'Cable', unitPrice: 5, qty: 2 }];

const saved: PersistedPosCart = {
  cart,
  clientOfflineId: 'pos-1',
  draft: {
    customerId: 'c1',
    customerName: 'Bilal Traders',
    customerCreditLimit: 50000,
    priceListId: '',
    bankAccountCode: 'bank-1',
    saleType: 'paid',
    paymentMode: 'bank',
    taxRatePct: 18,
    discountType: 'pct',
    discountValue: '2.55',
    tendered: '20',
    notes: '',
  },
  submitted: {
    summaryTotal: 9.5,
    branchId: 'branch-2',
    payload: {
      saleDate: '2026-12-09',
      paymentMode: 'bank',
      clientOfflineId: 'pos-1',
      customerId: 'c1',
      discountType: 'pct',
      discountValue: 2.55,
      lines: [{ productId: 'p', qty: 2, taxRatePct: 18 }],
    },
  },
};

beforeEach(() => {
  stubBrowserStorage();
});

describe('pos cart storage', () => {
  it('restores the whole checkout snapshot for the same org only', () => {
    savePosCart('o1', saved);

    expect(loadPosCart('o1')).toEqual(saved);
    expect(loadPosCart('o2').cart).toEqual([]);
    expect(loadPosCart('o2').submitted).toBeNull();
  });

  it('falls back to an empty cart on corrupt data', () => {
    window.sessionStorage.setItem('tezaccount_pos_cart_v2:o1', '{nope');

    expect(loadPosCart('o1').cart).toEqual([]);
  });

  it('carries a v1 cart and its retry id into v2 and deletes the v1 key', () => {
    window.sessionStorage.setItem('tezaccount_pos_cart_v1:o1', JSON.stringify({ cart, clientOfflineId: 'pos-old' }));

    expect(loadPosCart('o1')).toMatchObject({ cart, clientOfflineId: 'pos-old', submitted: null });
    expect(window.sessionStorage.getItem('tezaccount_pos_cart_v1:o1')).toBeNull();
  });

  it('keeps the branch a submitted sale was frozen at and defaults old ones to none', () => {
    savePosCart('o1', saved);

    expect(loadPosCart('o1').submitted?.branchId).toBe('branch-2');

    const legacy = { summaryTotal: 9.5, payload: saved.submitted?.payload };

    window.sessionStorage.setItem('tezaccount_pos_cart_v2:o1', JSON.stringify({ ...saved, submitted: legacy }));

    expect(loadPosCart('o1').submitted?.branchId).toBeNull();
  });

  it('reuses the cart id on retry and only creates one when none exists', () => {
    const first = reuseOrCreateClientOfflineId(null);

    expect(reuseOrCreateClientOfflineId(first)).toBe(first);
    expect(reuseOrCreateClientOfflineId(null)).not.toBe(first);
  });

  it('persists incomplete line drafts across reloads and strips drafts for removed products', () => {
    savePosCart('o1', {
      ...saved,
      lineDrafts: { p: { qtyText: '100000' }, orphan: { qtyText: '999999' } },
    });
    const restored = loadPosCart('o1');

    expect(restored.lineDrafts).toEqual({ p: { qtyText: '100000' } });
    expect(hasInvalidPosLineDrafts(restored.cart, restored.lineDrafts ?? {}, true)).toBe(true);

    const reconciled = reconcileRestoredPosCart(saved, new Set(['pos-1']));

    expect(reconciled.cart).toEqual([]);
    expect(reconciled.clientOfflineId).toBeNull();
    expect(reconciled.submitted).toBeNull();
    expect(reconcileRestoredPosCart(saved, new Set(['other-id'])).clientOfflineId).toBe('pos-1');
  });
});

describe('newSaleDraft', () => {
  it('clears customer, payment and amounts but keeps counter settings', () => {
    const next = newSaleDraft({ ...saved.draft, paymentMode: 'card', saleType: 'credit', tendered: '50', discountValue: '5' });

    expect(next).toEqual({
      ...EMPTY_POS_DRAFT,
      bankAccountCode: saved.draft.bankAccountCode,
      taxRatePct: saved.draft.taxRatePct,
      discountType: saved.draft.discountType,
    });
  });

  it('allows 412 repricing after an ambiguous transport drop while keeping 403/migration-hold/idempotency conflicts frozen', () => {
    expect(isDefinitivePosClientError(new ApiHttpError('changed', 412, undefined, undefined, 'POS_QUOTE_CHANGED'), true)).toBe(true);
    expect(isDefinitivePosClientError(new ApiHttpError('forbidden', 403, undefined, undefined, 'FORBIDDEN'), true)).toBe(false);
    expect(isDefinitivePosClientError(new ApiHttpError('hold', 409, undefined, undefined, 'MIGRATION_HOLD'), true)).toBe(false);
    expect(isDefinitivePosClientError(new ApiHttpError('in progress', 409, undefined, undefined, 'IDEMPOTENCY_IN_PROGRESS'), true)).toBe(false);
    expect(isDefinitivePosClientError(new ApiHttpError('credit', 400, undefined, undefined, 'CREDIT_LIMIT_EXCEEDED'), true)).toBe(true);
  });
});
