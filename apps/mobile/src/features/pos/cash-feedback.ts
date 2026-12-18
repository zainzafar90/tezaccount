import type { MinorUnits } from '@tezaccount/shared';
import { formatRupees } from '../../design/money';

export function cashFeedback(shortBy: MinorUnits | null) {
  if (shortBy === null) {
    return { label: 'Enter a valid cash amount', amount: '' };
  }

  if (shortBy > 0n) {
    return { label: 'Short by', amount: formatRupees(shortBy) };
  }

  return { label: 'Change due', amount: formatRupees(-shortBy) };
}

export function creditSaleToastMessage(invoiceNumber?: string): string {
  const trimmed = invoiceNumber?.trim();

  return trimmed ? `Credit sale ${trimmed} posted` : 'Credit sale posted';
}

export function unavailablePricingMessage(online: boolean, walkInAuto: boolean): string {
  if (online) {
    return 'Could not verify current prices. Retry before completing.';
  }

  if (walkInAuto) {
    return 'Offline: switch Price list to Standard to sell at catalog prices, or connect to verify Auto pricing.';
  }

  return 'Connect to verify customer or price list rates, or switch to Walk-in and Standard.';
}
