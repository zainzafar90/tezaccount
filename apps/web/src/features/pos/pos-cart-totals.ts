import { calculateDocumentLine, splitPosDiscount } from '@tezaccount/accounting-core';
import { isWithinPgBigIntMinor, minorStringToBigInt, minorToNumber, pctToBps, toMinor, type MinorUnits, type PosQuote } from '@tezaccount/shared';
import type { PosCartLine } from './pos-cart-lines';

export interface PosCartTotals {
  quote: PosQuote; subtotal: number; discount: number; total: number; discountExceedsSubtotal: boolean; discountInvalid: boolean;
}

type ParsedDiscount = { valid: boolean; flatMinor: MinorUnits; pctValue: number };

const RAW_DEC_RE = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const AMOUNT_2DP_RE = /^\d+(?:\.\d{1,2})?$/;
const PCT_4DP_RE = /^\d+(?:\.\d{1,4})?$/;
const INVALID_DISCOUNT: ParsedDiscount = { valid: false, flatMinor: 0n, pctValue: 0 };

export function parsePosDiscountInput(type: 'amount' | 'pct', raw: string): ParsedDiscount {
  const trimmed = raw.trim();

  if (!trimmed) {
    return { valid: true, flatMinor: 0n, pctValue: 0 };
  }

  if (!RAW_DEC_RE.test(trimmed)) {
    return INVALID_DISCOUNT;
  }

  const withZero = trimmed.startsWith('.') ? `0${trimmed}` : trimmed;
  const noTrailingDot = withZero.endsWith('.') ? withZero.slice(0, -1) : withZero;
  const normalized = noTrailingDot.includes('.')
    ? noTrailingDot.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
    : noTrailingDot;

  if (type === 'amount') {
    const minor = AMOUNT_2DP_RE.test(normalized) ? toMinor(normalized, 2) : null;

    return minor !== null && isWithinPgBigIntMinor(minor) ? { valid: true, flatMinor: minor, pctValue: 0 } : INVALID_DISCOUNT;
  }

  const pct = PCT_4DP_RE.test(normalized) ? Number(normalized) : Number.NaN;

  return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? { valid: true, flatMinor: 0n, pctValue: pct } : INVALID_DISCOUNT;
}

function linePricing(line: PosCartLine, taxBps: number, discount: { bps?: number; minor?: MinorUnits }) {
  const unitPriceMinor = line.unitPriceMinor === undefined ? toMinor(line.unitPrice) : minorStringToBigInt(line.unitPriceMinor);
  const amounts = calculateDocumentLine({
    qty: line.qty,
    unitPriceMinor,
    itemDiscountBps: line.defaultDiscountBps ?? 0,
    customerDiscountBps: 0,
    explicitLineDiscountBps: discount.bps,
    explicitDiscountMinor: discount.minor,
    taxRateBps: taxBps,
  });

  return { ...amounts, productId: line.productId, unitPriceMinor };
}

export function computePosCartTotals(
  cart: PosCartLine[], discountType: 'amount' | 'pct', discountValue: string, taxRatePct: number, priceListId: string | null = null
): PosCartTotals {
  const parsedDisc = parsePosDiscountInput(discountType, discountValue);
  const parsedDiscount = parsedDisc.valid ? parsedDisc.pctValue : 0;
  const taxBps = pctToBps(taxRatePct);
  const grosses = cart.map((line) => linePricing(line, 0, {}).grossMinor);
  const subtotalMinor = grosses.reduce((acc, g) => acc + g, 0n);
  const wantedFlat = discountType === 'amount' && parsedDisc.valid ? parsedDisc.flatMinor : 0n;
  const discountExceedsSubtotal = discountType === 'amount' && parsedDisc.valid && wantedFlat > subtotalMinor;
  const flat = discountType === 'amount' && wantedFlat > subtotalMinor ? subtotalMinor : wantedFlat;
  const shares = flat > 0n ? splitPosDiscount(flat, grosses) : [];
  const pctBps = pctToBps(Math.min(parsedDiscount, 100));
  const lines = cart.map((line, idx) =>
    linePricing(line, taxBps, discountType === 'pct' && parsedDiscount > 0 ? { bps: pctBps } : { minor: shares[idx] })
  );
  const discountMinor = lines.reduce((acc, l) => acc + l.discountMinor, 0n);
  const totalMinor = lines.reduce((acc, l) => acc + l.netTotalMinor, 0n);

  return {
    quote: {
      priceListId,
      totalMinor: totalMinor.toString(),
      lines: lines.map((line) => ({
        productId: line.productId,
        unitPriceMinor: line.unitPriceMinor.toString(),
        discountMinor: line.discountMinor.toString(),
        lineTotalMinor: line.netTotalMinor.toString(),
      })),
    },
    subtotal: minorToNumber(subtotalMinor),
    discount: minorToNumber(discountMinor),
    total: minorToNumber(totalMinor),
    discountExceedsSubtotal,
    discountInvalid: !parsedDisc.valid,
  };
}
