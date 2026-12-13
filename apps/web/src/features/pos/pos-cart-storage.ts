import type { SearchPartyHit } from '../masters/masters-search.api';
import { isWalkInCustomerName } from '../sales/default-settlement';
import type { PosCheckoutPayload } from './pos.api';
import type { PosCartLine } from './pos-cart-panel';
import type { PosLineDraft } from './pos-rapid-drafts';

export interface PosCheckoutDraft {
  customerId: string;
  customerName: string;
  customerCreditLimit: number;
  customerCreditLimitMinor?: string;
  priceListId: string;
  bankAccountCode: string;
  saleType: 'paid' | 'credit';
  paymentMode: string;
  taxRatePct: number;
  discountType: 'amount' | 'pct';
  discountValue: string;
  tendered: string;
  notes: string;
}

export interface SubmittedPosSale {
  payload: PosCheckoutPayload;
  summaryTotal: number;
  branchId: string | null;
  ambiguous?: boolean;
}

export interface PersistedPosCart {
  cart: PosCartLine[];
  lineDrafts?: Record<string, PosLineDraft>;
  clientOfflineId: string | null;
  draft: PosCheckoutDraft;
  submitted: SubmittedPosSale | null;
}

export const EMPTY_POS_DRAFT: PosCheckoutDraft = {
  customerId: '',
  customerName: '',
  customerCreditLimit: 0,
  priceListId: '',
  bankAccountCode: '',
  saleType: 'paid',
  paymentMode: 'cash',
  taxRatePct: 0,
  discountType: 'amount',
  discountValue: '',
  tendered: '',
  notes: '',
};

export function newSaleDraft(prev: PosCheckoutDraft): PosCheckoutDraft {
  return { ...EMPTY_POS_DRAFT, bankAccountCode: prev.bankAccountCode, taxRatePct: prev.taxRatePct, discountType: prev.discountType };
}

export function buildCustomerDraftPatch(
  customerId: string,
  hit: SearchPartyHit | undefined,
  prev: PosCheckoutDraft
): Partial<PosCheckoutDraft> {
  const customerName = hit?.businessName ?? '';
  const isNamed = Boolean(customerId) && Boolean(customerName) && !isWalkInCustomerName(customerName);

  return {
    customerId,
    customerName,
    customerCreditLimit: hit?.creditLimit ?? 0,
    customerCreditLimitMinor: hit?.creditLimitMinor,
    saleType: isNamed ? prev.saleType : 'paid',
    tendered: isNamed && prev.saleType === 'credit' ? prev.tendered : '',
  };
}

const EMPTY: PersistedPosCart = { cart: [], clientOfflineId: null, draft: EMPTY_POS_DRAFT, submitted: null };

export function posCartStorageKey(orgId: string): string {
  return `tezaccount_pos_cart_v2:${orgId}`;
}

function loadV1Cart(orgId: string, storage: Pick<Storage, 'getItem' | 'removeItem'>): PersistedPosCart | null {
  const key = `tezaccount_pos_cart_v1:${orgId}`;

  try {
    const old = JSON.parse(storage.getItem(key) ?? 'null') as { cart?: PosCartLine[]; clientOfflineId?: string | null } | null;

    if (!old || !Array.isArray(old.cart)) {
      return null;
    }

    storage.removeItem(key);

    return { ...EMPTY, cart: old.cart, clientOfflineId: old.clientOfflineId ?? null };
  } catch {
    return null;
  }
}

export function loadPosCart(orgId: string, storage: Pick<Storage, 'getItem' | 'removeItem'> = window.sessionStorage): PersistedPosCart {
  try {
    const parsed = JSON.parse(storage.getItem(posCartStorageKey(orgId)) ?? 'null') as Partial<PersistedPosCart> | null;

    if (!parsed || !Array.isArray(parsed.cart)) {
      return loadV1Cart(orgId, storage) ?? EMPTY;
    }

    const activeIds = new Set(parsed.cart.map((line) => line.productId));
    const restoredDrafts = parsed.lineDrafts && typeof parsed.lineDrafts === 'object'
      ? Object.fromEntries(Object.entries(parsed.lineDrafts).filter(([id, d]) => activeIds.has(id) && d && typeof d === 'object'))
      : {};

    return {
      cart: parsed.cart,
      ...(Object.keys(restoredDrafts).length > 0 ? { lineDrafts: restoredDrafts } : {}),
      clientOfflineId: parsed.clientOfflineId ?? null,
      draft: { ...EMPTY_POS_DRAFT, ...parsed.draft },
      submitted: parsed.submitted?.payload ? { ...parsed.submitted, branchId: parsed.submitted.branchId ?? null } : null,
    };
  } catch {
    return EMPTY;
  }
}

export function savePosCart(orgId: string, value: PersistedPosCart, storage: Pick<Storage, 'setItem'> = window.sessionStorage): void {
  try {
    storage.setItem(posCartStorageKey(orgId), JSON.stringify(value));
  } catch {
    /* Storage full or blocked; cart stays in memory */
  }
}

export function reconcileRestoredPosCart(
  restored: PersistedPosCart,
  queuedIds: ReadonlySet<string>
): PersistedPosCart {
  const id = restored.submitted?.payload.clientOfflineId ?? restored.clientOfflineId;

  if (id && queuedIds.has(id)) {
    return { cart: [], clientOfflineId: null, draft: newSaleDraft(restored.draft), submitted: null };
  }

  return restored;
}

export function reuseOrCreateClientOfflineId(current: string | null): string {
  return current ?? `pos-${crypto.randomUUID()}`;
}
