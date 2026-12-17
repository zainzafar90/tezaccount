import { calculateDocumentLine, convertTxnToBaseMinor } from '@tezaccount/accounting-core';
import {
  CURRENCY_BY_CODE, minorToDecimalString, minorToNumber, mulBps, normalizeExchangeRateString, pctToBps, toMinor,
  type BillFreightAllocationMethod, type SupplierBillLineRole,
} from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { PurchaseOrderDto, PurchasesOverviewDto } from './purchases.types';

export interface BillProdRow {
  key: string;
  productId: string;
  qty: string;
  unitCost: string;
  taxRatePct: string;
  lotCode: string;
  serialNumber?: string;
  warrantyDays: string;
  shelfExpiryDate?: string;
}

export interface BillExpRow {
  key: string;
  lineRole?: SupplierBillLineRole;
  allocationMethod?: BillFreightAllocationMethod;
  accountCode: string;
  description: string;
  amount: string;
  taxRatePct: string;
  assetCode?: string;
  assetCategory?: string;
  usefulLifeMonths?: string;
  depreciationMethod?: 'slm' | 'wdv';
  wdvRatePct?: string;
}

const MONEY_PATTERN = /^\d+(\.\d+)?$/;

function currencyDigits(code: string) {
  return CURRENCY_BY_CODE.get(code)?.minorDigits ?? 2;
}

function safeMinor(raw: string, digits: number): bigint {
  const trimmed = raw.trim();

  return MONEY_PATTERN.test(trimmed) ? toMinor(trimmed, digits) : 0n;
}

export function hasPurchaseTaxId(org?: { ntn?: string | null; stn?: string | null } | null) {
  return Boolean(org?.ntn?.trim() || org?.stn?.trim());
}

export function emptyBillProdRow(key: string): BillProdRow {
  return { key, productId: '', qty: '1', unitCost: '', taxRatePct: '0', lotCode: '', warrantyDays: '90', shelfExpiryDate: '' };
}

export function canBillOrderDirectly(po: PurchaseOrderDto) {
  return (po.status === 'approved' || po.status === 'partially_fulfilled')
    && po.lines.every(l => l.qtyReceived === l.qtyBilled)
    && po.lines.some(l => l.qtyOrdered > l.qtyReceived);
}

export function formatPurchaseAmount(amount: number, currency: string, prefix: string) {
  return formatDisplayCurrency(amount, currency === 'PKR' ? prefix : currency, currencyDigits(currency));
}

export function buildRowsFromPo(po: PurchaseOrderDto): BillProdRow[] {
  const digits = currencyDigits(po.currencyCode);
  const src = po.lines.filter(l => l.qtyOrdered > l.qtyReceived && l.qtyReceived === l.qtyBilled);

  return src.map((l, idx) => ({
    ...emptyBillProdRow(`po-${po.id}-${idx}`),
    productId: l.productId,
    qty: String(Number((l.qtyOrdered - l.qtyReceived).toFixed(4))),
    unitCost: digits ? minorToDecimalString(BigInt(l.unitCostMinor), digits) : l.unitCostMinor,
  }));
}

export function billProductsTotalMinor(rows: readonly BillProdRow[], digits = 2): bigint {
  return rows.reduce((sum, row) => {
    const qty = Number(row.qty);
    const unitPriceMinor = safeMinor(row.unitCost, digits);

    if (!row.productId || !(qty > 0) || unitPriceMinor <= 0n) {
      return sum;
    }

    const taxRateBps = pctToBps(Number(row.taxRatePct) || 0);

    return sum + calculateDocumentLine({ qty, unitPriceMinor, itemDiscountBps: 0, customerDiscountBps: 0, taxRateBps }).netTotalMinor;
  }, 0n);
}

export function billExpensesTotalMinor(rows: readonly BillExpRow[], digits = 2): bigint {
  return rows.reduce((sum, row) => {
    const amountMinor = safeMinor(row.amount, digits);

    if (!row.accountCode || amountMinor <= 0n) {
      return sum;
    }

    return sum + amountMinor + mulBps(amountMinor, pctToBps(Number(row.taxRatePct) || 0));
  }, 0n);
}

function isPartialProd(r: BillProdRow): boolean {
  if (r.serialNumber?.trim() && (!r.productId || Number(r.qty) !== 1)) {
    return true;
  }

  if (!r.productId && !r.unitCost.trim()) {
    return false;
  }

  return !(r.productId && Number(r.qty) > 0 && Number(r.unitCost) > 0);
}

function hasAnyExp(r: BillExpRow): boolean {
  return Boolean(r.accountCode || r.description.trim() || r.amount.trim() || r.assetCode?.trim());
}

function isPartialExp(r: BillExpRow): boolean {
  const role = r.lineRole ?? 'expense';

  if (!hasAnyExp(r)) {
    return false;
  }

  if (role === 'landed_cost_clearing' || role === 'capitalize_stock') {
    return !(r.description.trim() && Number(r.amount) > 0);
  }

  const filled = Boolean(r.accountCode && r.description.trim() && Number(r.amount) > 0);

  if (role === 'fixed_asset') {
    const wdvValid = r.depreciationMethod !== 'wdv' || (Number(r.wdvRatePct) > 0 && Number(r.wdvRatePct) <= 100);

    return !(filled && Boolean(r.assetCode?.trim()) && Number(r.usefulLifeMonths ?? '60') > 0 && wdvValid);
  }

  return !filled;
}

export function hasPartialBillRows(prods: BillProdRow[], exps: BillExpRow[]): boolean {
  return prods.some(isPartialProd) || exps.some(isPartialExp);
}

export function isBillProdRowComplete(r: BillProdRow): boolean {
  return Boolean(r.productId) && !isPartialProd(r);
}

export function isBillExpRowComplete(r: BillExpRow): boolean {
  return hasAnyExp(r) && !isPartialExp(r);
}

export function previewForeignBaseAmount(totalTxnMinor: bigint, currencyCode: string, exchangeRate: string): number | null {
  if (currencyCode === 'PKR' || totalTxnMinor <= 0n || !exchangeRate.trim()) {
    return null;
  }

  try {
    const rateStr = normalizeExchangeRateString(exchangeRate.trim());

    return minorToNumber(convertTxnToBaseMinor(totalTxnMinor, rateStr, currencyDigits(currencyCode), 2));
  } catch {
    return null;
  }
}

export function previewForeignMajorBase(amountMajor: string, currencyCode: string, exchangeRate: string): number | null {
  if (currencyCode === 'PKR' || !amountMajor.trim() || !exchangeRate.trim()) {
    return null;
  }

  try {
    return previewForeignBaseAmount(toMinor(amountMajor.trim(), currencyDigits(currencyCode)), currencyCode, exchangeRate);
  } catch {
    return null;
  }
}

export function resolveSupplierPaymentDefaults(
  data: PurchasesOverviewDto,
  supplierId: string,
  fxEnabled: boolean
): { currencyCode: string; amount: string; preferBank: boolean } {
  const chosen = data.suppliers.find((s) => s.id === supplierId);
  const openBills = data.bills.filter((b) => b.supplierId === supplierId && b.balanceDue > 0 && b.status !== 'voided');
  const foreignCcys = [...new Set(openBills.map((b) => b.currencyCode ?? 'PKR').filter((c) => c !== 'PKR'))];

  if (fxEnabled && foreignCcys.length === 1 && openBills.every((b) => (b.currencyCode ?? 'PKR') === foreignCcys[0])) {
    const ccy = foreignCcys[0] ?? 'PKR';
    const sumTxn = openBills.reduce((acc, b) => acc + (b.balanceDueTxn ?? b.balanceDue), 0);

    return { currencyCode: ccy, amount: sumTxn > 0 ? String(Number(sumTxn.toFixed(currencyDigits(ccy)))) : '', preferBank: true };
  }

  return { currencyCode: 'PKR', amount: chosen && chosen.balanceDue > 0 ? String(chosen.balanceDue) : '', preferBank: false };
}
