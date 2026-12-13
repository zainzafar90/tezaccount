import { minorStringToBigInt, minorToNumber, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';

export function rapidRateMinor(rate: string) {
  if (!rate.trim()) {
    return undefined;
  }

  return /^\d{1,12}(\.\d{1,2})?$/.test(rate.trim()) ? toMinor(rate.trim()).toString() : null;
}

export function addCartLine(cart: PosCartLine[], prod: SearchProductHit, qty: number, manualRateMinor?: string): PosCartLine[] {
  const step = Math.max(1, Math.floor(qty));
  const idx = cart.findIndex((line) => line.productId === prod.id);

  if (idx < 0) {
    return [...cart, {
      productId: prod.id, name: prod.name, qty: step, manualRateMinor,
      unitPrice: manualRateMinor ? minorToNumber(minorStringToBigInt(manualRateMinor)) : prod.salePrice,
      unitPriceMinor: manualRateMinor ?? prod.salePriceMinor, defaultDiscountBps: prod.itemDiscountBps,
    }];
  }

  return cart.map((line, i) => (i === idx ? { ...line, qty: line.qty + step } : line));
}

export function changeCartLineQty(cart: PosCartLine[], productId: string, delta: number): PosCartLine[] {
  return cart
    .map((line) => (line.productId === productId ? { ...line, qty: line.qty + delta } : line))
    .filter((line) => line.qty > 0);
}

export function removeCartLine(cart: PosCartLine[], productId: string): PosCartLine[] {
  return cart.filter((line) => line.productId !== productId);
}
