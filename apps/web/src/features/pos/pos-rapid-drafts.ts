import { isWithinPgBigIntMinor, toMinor } from '@tezaccount/shared';
import type { PosCartLine } from './pos-cart-types';

export const MAX_POS_LINE_QTY = 99999;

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

export function isValidPosRateAmount(raw: string, qty = 1): boolean {
  const normalized = normalizeRapidRate(raw);

  if (!normalized) {
    return false;
  }

  const minor = toMinor(normalized);

  return isWithinPgBigIntMinor(minor) && isWithinPgBigIntMinor(minor * BigInt(Math.max(1, Math.floor(qty))));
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
    if (item.customUnitPrice && !isValidPosRateAmount(item.customUnitPrice, item.qty)) {
      return true;
    }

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

      if (!COMPLETE_RAPID_RATE_RE.test(trimmed) || !isValidPosRateAmount(trimmed, item.qty) || trimmed !== current) {
        return true;
      }
    }

    return false;
  });
}
