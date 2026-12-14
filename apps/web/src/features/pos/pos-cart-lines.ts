import { isWithinPgBigIntMinor, minorStringToBigInt, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../masters/masters-search.api';

export interface PosCartLine {
  productId: string;
  name: string;
  unitPrice: number;
  unitPriceMinor?: string;
  customUnitPrice?: string;
  defaultDiscountBps?: number;
  qty: number;
}

export type PosCartLineMutationResult = { cart: PosCartLine[]; overflow: boolean };
export type LastAddedTarget = { id: string | null; seq: number };
export type RapidQtyValidation = { parsed: number | null; tooLarge: boolean; invalid: boolean };
export type PosLineDraft = { qtyText?: string; rateText?: string };

export const MAX_POS_LINE_QTY = 99999;

export const RAPID_DECIMAL_RE = /^\d*(\.\d{0,2})?$/;
export const COMPLETE_RAPID_RATE_RE = /^\d+(?:\.\d{1,2})?$/;

const VALID_RATE_RE = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;
const MAX_SAFE_MINOR_NUMBER = 90_000_000_000_000;

export function normalizeRapidRate(raw: string): string | null {
  const trimmed = raw.trim();
  const stripped = trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;

  if (!stripped || !VALID_RATE_RE.test(stripped)) {
    return null;
  }

  return stripped.startsWith('.') ? `0${stripped}` : stripped;
}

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

export function tryAddCartLine(cart: PosCartLine[], prod: SearchProductHit, qty: number): PosCartLineMutationResult {
  const step = Math.max(1, Number.isFinite(qty) ? Math.floor(qty) : 1);
  const idx = cart.findIndex((line) => line.productId === prod.id);
  const existing = cart[idx];

  if (step > MAX_POS_LINE_QTY || (existing && existing.qty + step > MAX_POS_LINE_QTY)) {
    return { cart, overflow: true };
  }

  if (!existing) {
    const line: PosCartLine = {
      productId: prod.id, name: prod.name, unitPrice: prod.salePrice, qty: step,
      unitPriceMinor: prod.salePriceMinor, defaultDiscountBps: prod.itemDiscountBps,
    };

    return { overflow: false, cart: [...cart, line] };
  }

  return { overflow: false, cart: cart.map((line, i) => (i === idx ? { ...line, qty: line.qty + step } : line)) };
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

  const next = cart.map((line) => (line.productId === productId ? { ...line, qty: line.qty + delta } : line));

  return { overflow: false, cart: next.filter((line) => line.qty > 0) };
}

export function changeCartLineQty(cart: PosCartLine[], productId: string, delta: number): PosCartLine[] {
  return tryChangeCartLineQty(cart, productId, delta).cart;
}

export function trySetCartLineQty(cart: PosCartLine[], productId: string, qty: number): PosCartLineMutationResult {
  const safe = Math.floor(qty);

  if (!Number.isFinite(safe) || safe <= 0) {
    return { cart: removeCartLine(cart, productId), overflow: false };
  }

  if (safe > MAX_POS_LINE_QTY) {
    return { cart, overflow: true };
  }

  return { overflow: false, cart: cart.map((line) => (line.productId === productId ? { ...line, qty: safe } : line)) };
}

export function setCartLineCustomPrice(cart: PosCartLine[], productId: string, customUnitPrice: string): PosCartLine[] {
  const trimmed = customUnitPrice.trim();
  const normalized = trimmed ? (normalizeRapidRate(trimmed) ?? trimmed) : undefined;

  return cart.map((line) => (line.productId === productId ? { ...line, customUnitPrice: normalized } : line));
}

export function resolveLastAddedTarget(current: LastAddedTarget, incoming: { id: string; seq: number }): LastAddedTarget {
  return incoming.seq >= current.seq ? { id: incoming.id, seq: incoming.seq } : current;
}

export function removeCartLine(cart: PosCartLine[], productId: string): PosCartLine[] {
  return cart.filter((line) => line.productId !== productId);
}

export function isValidPosRateAmount(raw: string, qty = 1): boolean {
  const normalized = normalizeRapidRate(raw);

  if (!normalized) {
    return false;
  }

  const minor = toMinor(normalized);

  return isWithinPgBigIntMinor(minor) && isWithinPgBigIntMinor(minor * BigInt(Math.max(1, Math.floor(qty))));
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

function isInvalidLineDraft(item: PosCartLine, draft: PosLineDraft, canOverridePrice: boolean): boolean {
  if (draft.qtyText !== undefined) {
    const check = validateRapidQtyInput(draft.qtyText);

    if (check.invalid || check.parsed === null || check.parsed !== item.qty) {
      return true;
    }
  }

  if (!canOverridePrice || draft.rateText === undefined) {
    return false;
  }

  const trimmed = draft.rateText.trim();

  return !COMPLETE_RAPID_RATE_RE.test(trimmed) || !isValidPosRateAmount(trimmed, item.qty) || trimmed !== (item.customUnitPrice ?? String(item.unitPrice));
}

export function hasInvalidPosLineDrafts(
  cart: readonly PosCartLine[],
  drafts: Readonly<Record<string, PosLineDraft>>,
  canOverridePrice: boolean
): boolean {
  return cart.some((item) => {
    if (item.customUnitPrice && !isValidPosRateAmount(item.customUnitPrice, item.qty)) {
      return true;
    }

    const draft = drafts[item.productId];

    return draft ? isInvalidLineDraft(item, draft, canOverridePrice) : false;
  });
}
