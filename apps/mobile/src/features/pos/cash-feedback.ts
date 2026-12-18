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

export function cashSaleToastMessage(params: {
  totalMinor: MinorUnits;
  tenderedMinor: MinorUnits;
  online: boolean;
}): string {
  const total = formatRupees(params.totalMinor);

  if (!params.online) {
    return `Saved offline (${total}). Will sync when online.`;
  }

  const changeMinor = params.tenderedMinor - params.totalMinor;

  if (changeMinor > 0n) {
    return `Cash sale ${total} saved · Change ${formatRupees(changeMinor)}`;
  }

  return `Cash sale ${total} saved`;
}

export function creditSaleToastMessage(invoiceNumber?: string): string {
  const trimmed = invoiceNumber?.trim();

  return trimmed ? `Credit sale ${trimmed} posted` : 'Credit sale posted';
}
