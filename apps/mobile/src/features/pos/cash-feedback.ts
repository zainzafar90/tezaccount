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
