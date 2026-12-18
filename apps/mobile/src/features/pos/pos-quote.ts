import { calculateDocumentLine } from '@tezaccount/accounting-core';
import { minorStringToBigInt, toMinor, type MinorUnits, type PosQuote } from '@tezaccount/shared';
import type { CartLine } from './pos-cart';

export interface PricedCart {
  totalMinor: MinorUnits;
  quote: PosQuote;
}

export function priceCart(lines: readonly CartLine[], priceListId: string | null = null): PricedCart {
  const priced = lines.map((line) => {
    const unitPriceMinor = minorStringToBigInt(line.unitPriceMinor);
    const amounts = calculateDocumentLine({
      qty: line.qty,
      unitPriceMinor,
      itemDiscountBps: line.itemDiscountBps,
      customerDiscountBps: 0,
      taxRateBps: 0,
    });

    return { productId: line.productId, unitPriceMinor, discountMinor: amounts.discountMinor, netTotalMinor: amounts.netTotalMinor };
  });
  const totalMinor = priced.reduce((sum, line) => sum + line.netTotalMinor, 0n);

  return {
    totalMinor,
    quote: {
      priceListId,
      totalMinor: totalMinor.toString(),
      lines: priced.map((line) => ({
        productId: line.productId,
        unitPriceMinor: line.unitPriceMinor.toString(),
        discountMinor: line.discountMinor.toString(),
        lineTotalMinor: line.netTotalMinor.toString(),
      })),
    },
  };
}

const CASH_STEPS_MINOR = [10_000n, 50_000n, 100_000n, 500_000n, 1_000_000n];

export function cashTenderOptions(totalMinor: MinorUnits): MinorUnits[] {
  const options: MinorUnits[] = [totalMinor];

  for (const step of CASH_STEPS_MINOR) {
    const rounded = ((totalMinor + step - 1n) / step) * step;

    if (rounded > totalMinor && !options.includes(rounded) && options.length < 4) {
      options.push(rounded);
    }
  }

  return options;
}

const CASH_INPUT_RE = /^\d{1,12}(\.\d{1,2})?$/;

export function parseCashInput(text: string): MinorUnits | null {
  const trimmed = text.trim().replace(/,/g, '');

  return CASH_INPUT_RE.test(trimmed) ? toMinor(trimmed) : null;
}

export function activeTender(options: readonly MinorUnits[], selected: MinorUnits | null, customText: string): MinorUnits | null {
  if (customText.trim()) {
    return null;
  }

  return selected ?? options[0] ?? null;
}
