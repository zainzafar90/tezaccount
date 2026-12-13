import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';

export const MAX_POS_LINE_QTY = 99999;

export function addCartLine(cart: PosCartLine[], prod: SearchProductHit, qty: number): PosCartLine[] {
  const step = Math.min(Math.max(1, Math.floor(qty)), MAX_POS_LINE_QTY);
  const idx = cart.findIndex((line) => line.productId === prod.id);

  if (idx < 0) {
    return [...cart, {
      productId: prod.id, name: prod.name, unitPrice: prod.salePrice, qty: step,
      unitPriceMinor: prod.salePriceMinor, defaultDiscountBps: prod.itemDiscountBps,
    }];
  }

  return cart.map((line, i) => (i === idx ? { ...line, qty: Math.min(line.qty + step, MAX_POS_LINE_QTY) } : line));
}

export function changeCartLineQty(cart: PosCartLine[], productId: string, delta: number): PosCartLine[] {
  return cart
    .map((line) => (line.productId === productId ? { ...line, qty: Math.min(line.qty + delta, MAX_POS_LINE_QTY) } : line))
    .filter((line) => line.qty > 0);
}

export function setCartLineQty(cart: PosCartLine[], productId: string, qty: number): PosCartLine[] {
  const safe = Math.floor(qty);

  if (!Number.isFinite(safe) || safe <= 0) {
    return cart.filter((line) => line.productId !== productId);
  }

  return cart.map((line) => (line.productId === productId ? { ...line, qty: Math.min(safe, MAX_POS_LINE_QTY) } : line));
}

const VALID_RATE_RE = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;

export const RAPID_DECIMAL_RE = /^\d*(\.\d{0,2})?$/;
export const COMPLETE_RAPID_RATE_RE = /^\d+(?:\.\d{1,2})?$/;

export function normalizeRapidRate(raw: string): string | null {
  const trimmed = raw.trim();
  const stripped = trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;

  if (!stripped || !VALID_RATE_RE.test(stripped)) {
    return null;
  }

  return stripped.startsWith('.') ? `0${stripped}` : stripped;
}

export function setCartLineCustomPrice(cart: PosCartLine[], productId: string, customUnitPrice: string): PosCartLine[] {
  const trimmed = customUnitPrice.trim();
  const normalized = trimmed ? (normalizeRapidRate(trimmed) ?? trimmed) : undefined;

  return cart.map((line) => (
    line.productId === productId
      ? { ...line, customUnitPrice: normalized }
      : line
  ));
}

export function removeCartLine(cart: PosCartLine[], productId: string): PosCartLine[] {
  return cart.filter((line) => line.productId !== productId);
}
