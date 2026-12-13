import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';

export function addCartLine(cart: PosCartLine[], prod: SearchProductHit, qty: number): PosCartLine[] {
  const step = Math.max(1, Math.floor(qty));
  const idx = cart.findIndex((line) => line.productId === prod.id);

  if (idx < 0) {
    return [...cart, {
      productId: prod.id, name: prod.name, unitPrice: prod.salePrice, qty: step,
      unitPriceMinor: prod.salePriceMinor, defaultDiscountBps: prod.itemDiscountBps,
    }];
  }

  return cart.map((line, i) => (i === idx ? { ...line, qty: line.qty + step } : line));
}

export function changeCartLineQty(cart: PosCartLine[], productId: string, delta: number): PosCartLine[] {
  return cart
    .map((line) => (line.productId === productId ? { ...line, qty: line.qty + delta } : line))
    .filter((line) => line.qty > 0);
}

export function setCartLineQty(cart: PosCartLine[], productId: string, qty: number): PosCartLine[] {
  const safe = Math.floor(qty);

  if (!Number.isFinite(safe) || safe <= 0) {
    return cart.filter((line) => line.productId !== productId);
  }

  return cart.map((line) => (line.productId === productId ? { ...line, qty: Math.min(safe, 99999) } : line));
}

export function setCartLineCustomPrice(cart: PosCartLine[], productId: string, customUnitPrice: string): PosCartLine[] {
  const trimmed = customUnitPrice.trim();

  return cart.map((line) => (
    line.productId === productId
      ? { ...line, customUnitPrice: trimmed || undefined }
      : line
  ));
}

export function removeCartLine(cart: PosCartLine[], productId: string): PosCartLine[] {
  return cart.filter((line) => line.productId !== productId);
}
