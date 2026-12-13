import { computeDocumentLinePricing } from '@tezaccount/accounting-core';
import { MAX_SAFE_QTY, minorStringToBigInt, minorToDecimalString, minorToNumber, pctToBps, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../../masters/masters-search.api';

const RAW_DECIMAL_RE = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const EXACT_DECIMAL_RE = /^(?:\d+(?:\.\d{0,4})?|\.\d{1,4})$/;
const MAX_SAFE_MONEY_NUM = 90_000_000_000_000;

export const MAX_SALES_LINE_QTY = MAX_SAFE_QTY;

function preservesExactWireQty(trimmed: string, qty: number): boolean {
  const normalized = parseExactDecimalInput(trimmed);

  if (!normalized || !Number.isFinite(qty) || qty <= 0 || qty > MAX_SALES_LINE_QTY) {
    return false;
  }

  return toMinor(normalized, 4) === toMinor(qty, 4);
}

export function isSalesLineQtyOutOfRange(raw: string): boolean {
  const trimmed = raw.trim();

  if (!trimmed) {
    return false;
  }

  const qty = Number(trimmed);

  if (!Number.isFinite(qty) || qty > MAX_SALES_LINE_QTY) {
    return true;
  }

  return qty > 0 && parseExactDecimalInput(trimmed) !== null && !preservesExactWireQty(trimmed, qty);
}

export function isValidSalesLineQty(raw: string): boolean {
  const trimmed = raw.trim();

  if (!trimmed) {
    return false;
  }

  const qty = Number(trimmed);

  return preservesExactWireQty(trimmed, qty);
}

export function parseExactDecimalInput(raw: string): string | null {
  const trimmed = raw.trim();

  if (!trimmed || !RAW_DECIMAL_RE.test(trimmed)) {
    return null;
  }

  const withLeadingZero = trimmed.startsWith('.') ? `0${trimmed}` : trimmed;
  const withoutTrailingDot = withLeadingZero.endsWith('.') ? withLeadingZero.slice(0, -1) : withLeadingZero;

  if (EXACT_DECIMAL_RE.test(withoutTrailingDot)) {
    return withoutTrailingDot;
  }

  const normalized = withoutTrailingDot.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');

  return EXACT_DECIMAL_RE.test(normalized) ? normalized : null;
}

export interface SalesDraftLine {
  key: string;
  productId: string;
  lotId: string;
  businessUnitId: string;
  qty: string;
  unitPrice: string;
  discountPct: string;
  taxRatePct: string;
}

export function createEmptySalesLine(seed?: string): SalesDraftLine {
  return {
    key: seed ?? `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: '',
    lotId: '',
    businessUnitId: '',
    qty: '1',
    unitPrice: '',
    discountPct: '',
    taxRatePct: '0',
  };
}

export interface ExpectedSalesLinePricing {
  productId: string;
  businessUnitId: string;
  qtyOrdered: string;
  unitPriceMinor: string;
  discountBps: number;
  taxBps: number;
  lineTotalMinor: string;
}

export type PricedSalesProduct = Pick<SearchProductHit, 'salePrice'> & {
  salePriceMinor?: string;
  defaultBusinessUnitId?: string | null;
  resolvedDefaultDiscountBps?: number;
  resolvedCustomerDiscountBps?: number;
};

export function computeSalesDraftTotals(
  lines: readonly SalesDraftLine[],
  selectedProducts: ReadonlyMap<string, PricedSalesProduct>,
  defaultCustomerDiscountPct = 0
): { lineTotals: number[]; pricedLines: ExpectedSalesLinePricing[]; totalQty: number; estimatedTotal: number; estimatedTotalMinor: bigint } {
  let totalQty = 0;
  let totalMinor = 0n;
  const pricedLines: ExpectedSalesLinePricing[] = [];
  const fallbackCustomerDiscountBps = pctToBps(Math.min(100, Math.max(0, defaultCustomerDiscountPct)));
  const lineTotals = lines.map((line) => {
    if (!line.productId || !isValidSalesLineQty(line.qty)) {
      return 0;
    }

    const qty = Number(line.qty);
    const qtyOrdered = minorToDecimalString(toMinor(qty, 4), 4);
    const rawPrice = line.unitPrice.trim();
    const product = selectedProducts.get(line.productId);
    let unitPriceMinor: bigint;

    if (!rawPrice) {
      if (product?.salePriceMinor) {
        unitPriceMinor = minorStringToBigInt(product.salePriceMinor);
      } else {
        const fallbackPrice = product?.salePrice ?? 0;

        unitPriceMinor = Number.isFinite(fallbackPrice) && Math.abs(fallbackPrice) <= MAX_SAFE_MONEY_NUM ? toMinor(fallbackPrice) : 0n;
      }
    } else {
      const normalized = parseExactDecimalInput(rawPrice);

      unitPriceMinor = normalized ? toMinor(normalized) : 0n;
    }

    const enteredDisc = line.discountPct.trim() ? Math.min(100, Math.max(0, Number(line.discountPct) || 0)) : 0;
    const enteredDiscountBps = pctToBps(enteredDisc);
    const taxPct = Math.min(100, Math.max(0, Number(line.taxRatePct) || 0));
    const taxBps = pctToBps(taxPct);
    const lineDefaultDiscountBps = product?.resolvedDefaultDiscountBps !== undefined
      ? product.resolvedDefaultDiscountBps
      : fallbackCustomerDiscountBps;
    let lineCustomerDiscountBps = fallbackCustomerDiscountBps > 0 ? lineDefaultDiscountBps : 0;

    if (product?.resolvedCustomerDiscountBps !== undefined) {
      lineCustomerDiscountBps = product.resolvedCustomerDiscountBps;
    }

    const priced = computeDocumentLinePricing({
      qty: Number(qtyOrdered),
      unitPriceMinor,
      itemDiscountBps: enteredDiscountBps > 0 ? enteredDiscountBps : lineDefaultDiscountBps,
      customerDiscountBps: lineCustomerDiscountBps,
      taxBps,
    });

    totalQty += qty;
    totalMinor += priced.lineTotalMinor;
    pricedLines.push({
      productId: line.productId,
      businessUnitId: line.businessUnitId || product?.defaultBusinessUnitId || '',
      qtyOrdered,
      unitPriceMinor: unitPriceMinor.toString(),
      discountBps: priced.appliedDiscountBps,
      taxBps,
      lineTotalMinor: priced.lineTotalMinor.toString(),
    });

    return minorToNumber(priced.lineTotalMinor);
  });

  return { lineTotals, pricedLines, totalQty, estimatedTotal: minorToNumber(totalMinor), estimatedTotalMinor: totalMinor };
}
