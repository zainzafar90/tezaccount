import { computeDocumentLinePricing } from '@tezaccount/accounting-core';
import { minorStringToBigInt, minorToNumber, pctToBps, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../../masters/masters-search.api';

const EXACT_DECIMAL_RE = /^(?:\d+(?:\.\d{0,4})?|\.\d{1,4})$/;

export function parseExactDecimalInput(raw: string): string | null {
  const trimmed = raw.trim();

  if (!trimmed || !EXACT_DECIMAL_RE.test(trimmed)) {
    return null;
  }

  const withLeadingZero = trimmed.startsWith('.') ? `0${trimmed}` : trimmed;

  return withLeadingZero.endsWith('.') ? withLeadingZero.slice(0, -1) : withLeadingZero;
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

export function computeSalesDraftTotals(
  lines: readonly SalesDraftLine[],
  selectedProducts: ReadonlyMap<string, Pick<SearchProductHit, 'salePrice'> & { salePriceMinor?: string }>,
  defaultCustomerDiscountPct = 0
): { lineTotals: number[]; totalQty: number; estimatedTotal: number; estimatedTotalMinor: bigint } {
  let totalQty = 0;
  let totalMinor = 0n;
  const customerDiscountBps = pctToBps(Math.min(100, Math.max(0, defaultCustomerDiscountPct)));
  const lineTotals = lines.map((line) => {
    const qty = Math.max(0, Number(line.qty) || 0);

    if (!line.productId || qty <= 0) {
      return 0;
    }

    const rawPrice = line.unitPrice.trim();
    const product = selectedProducts.get(line.productId);
    let unitPriceMinor: bigint;

    if (!rawPrice) {
      unitPriceMinor = product?.salePriceMinor
        ? minorStringToBigInt(product.salePriceMinor)
        : toMinor(product?.salePrice ?? 0);
    } else {
      const normalized = parseExactDecimalInput(rawPrice);

      unitPriceMinor = normalized ? toMinor(normalized) : 0n;
    }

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

  return { lineTotals, totalQty, estimatedTotal: minorToNumber(totalMinor), estimatedTotalMinor: totalMinor };
}
