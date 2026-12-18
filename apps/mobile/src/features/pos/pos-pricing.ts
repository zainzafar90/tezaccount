import { isWalkInCustomerName, type MinorUnits } from '@tezaccount/shared';
import type { CartLine } from './pos-cart';

export interface PosCustomer {
  id: string;
  businessName: string;
  phone: string;
  accountNumber: string;
  creditLimitMinor?: string;
  priceListId?: string | null;
  priceListName?: string | null;
}

export type PriceListSelection =
  | { kind: 'auto' }
  | { kind: 'standard' }
  | { kind: 'list'; id: string; name: string };

export interface PriceListOption {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface ResolvedProductRate {
  name?: string;
  unitPriceMinor: string;
  defaultDiscountBps: number;
}

export type PosPricingState = 'ready' | 'loading' | 'unavailable';

export const AUTO_PRICE_LIST: PriceListSelection = { kind: 'auto' };
export const STANDARD_PRICE_LIST: PriceListSelection = { kind: 'standard' };

export function isNamedPosCustomer(customer: PosCustomer | null): customer is PosCustomer {
  return Boolean(customer && !isWalkInCustomerName(customer.businessName));
}

export function priceListOverrideFor(selection: PriceListSelection): string | null | undefined {
  if (selection.kind === 'auto') {
    return undefined;
  }

  return selection.kind === 'standard' ? null : selection.id;
}

export function priceListQueryParam(selection: PriceListSelection): string | undefined {
  if (selection.kind === 'auto') {
    return undefined;
  }

  return selection.kind === 'standard' ? 'none' : selection.id;
}

export function priceListChipLabel(
  selection: PriceListSelection,
  resolvedName: string | null,
  defaultName: string | null
): string {
  if (selection.kind === 'standard') {
    return 'Standard';
  }

  if (selection.kind === 'list') {
    return selection.name;
  }

  const active = resolvedName ?? defaultName;

  return active ? `Auto · ${active}` : 'Auto';
}

export function applyResolvedPrices(
  lines: readonly CartLine[],
  prices: Readonly<Record<string, ResolvedProductRate>> | undefined
): CartLine[] {
  if (!prices) {
    return lines as CartLine[];
  }

  let changed = false;
  const next = lines.map((line) => {
    const rate = prices[line.productId];

    if (!rate) {
      return line;
    }

    if (rate.unitPriceMinor === line.unitPriceMinor && rate.defaultDiscountBps === line.itemDiscountBps) {
      return line;
    }

    changed = true;

    return {
      ...line,
      unitPriceMinor: rate.unitPriceMinor,
      itemDiscountBps: rate.defaultDiscountBps,
    };
  });

  return changed ? next : (lines as CartLine[]);
}

export function resolvePricingState(params: {
  cartCount: number;
  online: boolean;
  customer: PosCustomer | null;
  selection: PriceListSelection;
  optionsKnown: boolean;
  defaultPriceListId?: string;
  hasData: boolean;
  fetching: boolean;
  hasError: boolean;
}): PosPricingState {
  if (params.cartCount === 0) {
    return 'ready';
  }

  const confirmedNoDefault = params.optionsKnown && !params.defaultPriceListId;
  const offlineRetail = !params.customer
    && (params.selection.kind === 'standard' || (params.selection.kind === 'auto' && confirmedNoDefault));

  if (!params.online) {
    return params.hasData || offlineRetail ? 'ready' : 'unavailable';
  }

  if (params.hasError) {
    return 'unavailable';
  }

  if (!params.hasData || params.fetching) {
    return 'loading';
  }

  return 'ready';
}

export interface CreditEvaluation {
  validAmount: boolean;
  exceedsTotal: boolean;
  fullPaidOnCredit: boolean;
  onCreditMinor: MinorUnits;
  projectedExposureMinor: MinorUnits;
  creditLimitMinor: MinorUnits;
  overLimit: boolean;
  blockedAtZero: boolean;
}

export function evaluateCreditSale(params: {
  totalMinor: MinorUnits;
  paidNowMinor: MinorUnits | null;
  openBalanceMinor?: MinorUnits;
  creditLimitMinor?: MinorUnits;
  blockZeroCreditLimit: boolean;
}): CreditEvaluation {
  const validAmount = params.paidNowMinor !== null && params.paidNowMinor >= 0n;
  const paid = validAmount && params.paidNowMinor !== null ? params.paidNowMinor : 0n;
  const exceedsTotal = validAmount && paid > params.totalMinor;
  const fullPaidOnCredit = validAmount && params.totalMinor > 0n && paid === params.totalMinor;
  const onCreditMinor = validAmount && params.totalMinor > paid ? params.totalMinor - paid : 0n;
  const hasBalance = params.openBalanceMinor !== undefined;
  const projectedExposureMinor = (params.openBalanceMinor ?? 0n) + onCreditMinor;
  const creditLimitMinor = params.creditLimitMinor ?? 0n;
  const overPositiveLimit = hasBalance && creditLimitMinor > 0n && projectedExposureMinor > creditLimitMinor;
  const blockedAtZero = hasBalance && creditLimitMinor <= 0n && params.blockZeroCreditLimit && projectedExposureMinor > 0n;
  const overLimit = onCreditMinor > 0n && (overPositiveLimit || blockedAtZero);

  return {
    validAmount,
    exceedsTotal,
    fullPaidOnCredit,
    onCreditMinor,
    projectedExposureMinor,
    creditLimitMinor,
    overLimit,
    blockedAtZero,
  };
}
