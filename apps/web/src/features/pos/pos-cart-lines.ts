import { minorStringToBigInt, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';

export const MAX_POS_LINE_QTY = 99999;

const MAX_SAFE_MINOR_NUMBER = 90_000_000_000_000;

export function resolveExactMinor(minorStr: string | undefined, fallbackNum: number | undefined): bigint {
  const trimmed = minorStr?.trim();

  if (trimmed && /^-?\d+$/.test(trimmed)) {
    return minorStringToBigInt(trimmed);
  }

  if (fallbackNum === undefined || !Number.isFinite(fallbackNum)) {
    return 0n;
  }

  if (Math.abs(fallbackNum) <= MAX_SAFE_MINOR_NUMBER) {
    return toMinor(fallbackNum);
  }

  return BigInt(Math.round(fallbackNum)) * 100n;
}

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

export interface RapidQtyValidation {
  parsed: number | null;
  tooLarge: boolean;
  invalid: boolean;
}

export function validateRapidQtyInput(raw: string): RapidQtyValidation {
  const trimmed = raw.trim();

  if (!trimmed) {
    return { parsed: null, tooLarge: false, invalid: false };
  }

  if (!/^\d+$/.test(trimmed)) {
    return { parsed: null, tooLarge: false, invalid: true };
  }

  const parsed = Number.parseInt(trimmed, 10);
  const tooLarge = !Number.isFinite(parsed) || parsed > MAX_POS_LINE_QTY;

  return { parsed, tooLarge, invalid: tooLarge || parsed <= 0 };
}

export interface PosLineDraft {
  qtyText?: string;
  rateText?: string;
}

export function hasInvalidPosLineDrafts(
  cart: readonly PosCartLine[],
  drafts: Readonly<Record<string, PosLineDraft>>,
  canOverridePrice: boolean
): boolean {
  return cart.some((item) => {
    const draft = drafts[item.productId];

    if (!draft) {
      return false;
    }

    if (draft.qtyText !== undefined) {
      const check = validateRapidQtyInput(draft.qtyText);

      if (check.invalid || check.parsed === null || check.parsed !== item.qty) {
        return true;
      }
    }

    if (canOverridePrice && draft.rateText !== undefined) {
      const trimmed = draft.rateText.trim();
      const current = item.customUnitPrice ?? String(item.unitPrice);

      if (!COMPLETE_RAPID_RATE_RE.test(trimmed) || trimmed !== current) {
        return true;
      }
    }

    return false;
  });
}
