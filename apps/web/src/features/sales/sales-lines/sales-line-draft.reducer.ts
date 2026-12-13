import { computeDocumentLinePricing } from '@tezaccount/accounting-core';
import { minorToNumber, pctToBps, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../../masters/masters-search.api';

const DECIMAL_RATE_RE = /^\d+(\.\d{1,4})?$/;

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

export function computeSalesDraftTotals(
  lines: readonly SalesDraftLine[],
  selectedProducts: ReadonlyMap<string, Pick<SearchProductHit, 'salePrice'>>,
  defaultCustomerDiscountPct = 0
): { lineTotals: number[]; totalQty: number; estimatedTotal: number } {
  let totalQty = 0;
  let totalMinor = 0n;
  const customerDiscountBps = pctToBps(Math.min(100, Math.max(0, defaultCustomerDiscountPct)));
  const lineTotals = lines.map((line) => {
    const qty = Math.max(0, Number(line.qty) || 0);

    if (!line.productId || qty <= 0) {
      return 0;
    }

    const rawPrice = line.unitPrice.trim();
    const fallbackRate = selectedProducts.get(line.productId)?.salePrice ?? 0;
    const unitPriceMinor = rawPrice && DECIMAL_RATE_RE.test(rawPrice) ? toMinor(rawPrice) : toMinor(fallbackRate);
    const enteredDisc = line.discountPct.trim() ? Math.min(100, Math.max(0, Number(line.discountPct) || 0)) : 0;
    const taxPct = Math.min(100, Math.max(0, Number(line.taxRatePct) || 0));
    const priced = computeDocumentLinePricing({
      qty,
      unitPriceMinor,
      itemDiscountBps: pctToBps(enteredDisc),
      customerDiscountBps,
      taxBps: pctToBps(taxPct),
    });

    totalQty += qty;
    totalMinor += priced.lineTotalMinor;

    return minorToNumber(priced.lineTotalMinor);
  });

  return { lineTotals, totalQty, estimatedTotal: minorToNumber(totalMinor) };
}
