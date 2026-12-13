import { mulQtyMinor, toMinor, type MinorUnits } from '@tezaccount/shared';
import type { PosCartLine } from './pos-cart-panel';
import { cartLineListRateMinor, cartLineRateMinor } from './pos-cart-totals';

export const POS_MAX_LINE_QTY = 999;

const QTY_RE = /^\d{1,4}$/;
const RATE_RE = /^\d{1,12}(\.\d{1,2})?$/;

export type RapidCell = 'qty' | 'rate';

export interface RapidLineDraft {
  qty?: string;
  rate?: string;
}

export type RapidLineDrafts = Readonly<Record<string, RapidLineDraft>>;

export type RapidEntryIssue = { kind: 'search' } | { kind: RapidCell; productId: string };

export function parseRapidQty(text: string): number | null {
  const trimmed = text.trim();

  if (!QTY_RE.test(trimmed)) {
    return null;
  }

  const qty = Number(trimmed);

  return qty >= 1 && qty <= POS_MAX_LINE_QTY ? qty : null;
}

export function parseRapidRate(text: string): MinorUnits | null {
  const trimmed = text.trim();

  if (!RATE_RE.test(trimmed)) {
    return null;
  }

  const minor = toMinor(trimmed);

  return minor > 0n ? minor : null;
}

export function isValidRapidCell(cell: RapidCell, text: string): boolean {
  return cell === 'qty' ? parseRapidQty(text) !== null : parseRapidRate(text) !== null;
}

/* A rate equal to the list rate is no override */
export function rateOverrideFor(line: PosCartLine, rateMinor: MinorUnits): string | undefined {
  return rateMinor === cartLineListRateMinor(line) ? undefined : rateMinor.toString();
}

export function rapidLineAmountMinor(line: PosCartLine): MinorUnits {
  return mulQtyMinor(line.qty, cartLineRateMinor(line));
}

export function rapidSubtotalMinor(lines: PosCartLine[]): MinorUnits {
  return lines.reduce((acc, line) => acc + rapidLineAmountMinor(line), 0n);
}

export function findRapidEntryIssue(searchText: string, lines: PosCartLine[], drafts: RapidLineDrafts): RapidEntryIssue | null {
  for (const line of lines) {
    const draft = drafts[line.productId];

    if (draft?.qty !== undefined && parseRapidQty(draft.qty) === null) {
      return { kind: 'qty', productId: line.productId };
    }

    if (draft?.rate !== undefined && parseRapidRate(draft.rate) === null) {
      return { kind: 'rate', productId: line.productId };
    }
  }

  return searchText.trim() ? { kind: 'search' } : null;
}
