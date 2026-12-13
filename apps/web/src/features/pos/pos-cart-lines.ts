import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';

export const MAX_POS_LINE_QTY = 99999;

export interface PosCartLineMutationResult {
  cart: PosCartLine[];
  overflow: boolean;
}

export function tryAddCartLine(cart: PosCartLine[], prod: SearchProductHit, qty: number): PosCartLineMutationResult {
  const rawStep = Number.isFinite(qty) ? Math.floor(qty) : 1;
  const step = Math.max(1, rawStep);

  if (step > MAX_POS_LINE_QTY) {
    return { cart, overflow: true };
  }

  const idx = cart.findIndex((line) => line.productId === prod.id);

  if (idx < 0) {
    return {
      overflow: false,
      cart: [...cart, {
        productId: prod.id, name: prod.name, unitPrice: prod.salePrice, qty: step,
        unitPriceMinor: prod.salePriceMinor, defaultDiscountBps: prod.itemDiscountBps,
      }],
    };
  }

  const existing = cart[idx];

  if (existing && existing.qty + step > MAX_POS_LINE_QTY) {
    return { cart, overflow: true };
  }

  return {
    overflow: false,
    cart: cart.map((line, i) => (i === idx ? { ...line, qty: line.qty + step } : line)),
  };
}

export function addCartLine(cart: PosCartLine[], prod: SearchProductHit, qty: number): PosCartLine[] {
  return tryAddCartLine(cart, prod, qty).cart;
}

export function tryChangeCartLineQty(cart: PosCartLine[], productId: string, delta: number): PosCartLineMutationResult {
  const existing = cart.find((line) => line.productId === productId);

  if (!existing) {
    return { cart, overflow: false };
  }

  if (delta > 0 && existing.qty + delta > MAX_POS_LINE_QTY) {
    return { cart, overflow: true };
  }

  return {
    overflow: false,
    cart: cart
      .map((line) => (line.productId === productId ? { ...line, qty: line.qty + delta } : line))
      .filter((line) => line.qty > 0),
  };
}

export function changeCartLineQty(cart: PosCartLine[], productId: string, delta: number): PosCartLine[] {
  return tryChangeCartLineQty(cart, productId, delta).cart;
}

export function trySetCartLineQty(cart: PosCartLine[], productId: string, qty: number): PosCartLineMutationResult {
  const safe = Math.floor(qty);

  if (!Number.isFinite(safe) || safe <= 0) {
    return { cart: cart.filter((line) => line.productId !== productId), overflow: false };
  }

  if (safe > MAX_POS_LINE_QTY) {
    return { cart, overflow: true };
  }

  return {
    overflow: false,
    cart: cart.map((line) => (line.productId === productId ? { ...line, qty: safe } : line)),
  };
}

export function setCartLineQty(cart: PosCartLine[], productId: string, qty: number): PosCartLine[] {
  return trySetCartLineQty(cart, productId, qty).cart;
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

export interface LastAddedTarget {
  id: string | null;
  seq: number;
}

export function resolveLastAddedTarget(current: LastAddedTarget, incoming: { id: string; seq: number }): LastAddedTarget {
  if (incoming.seq >= current.seq) {
    return { id: incoming.id, seq: incoming.seq };
  }

  return current;
}

export function removeCartLine(cart: PosCartLine[], productId: string): PosCartLine[] {
  return cart.filter((line) => line.productId !== productId);
}
