import type { JournalLineInput } from '@tezaccount/accounting-core';
import { DomainError } from '../../infra/errors.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';

export function assertPositiveTransfer(amountMinor: bigint) {
  if (amountMinor <= 0n) {
    throw new DomainError('Transfer amount must be positive', 400, 'INVALID_AMOUNT');
  }
}

export function fxRealizedLines(params: {
  diffMinor: bigint;
  label: string;
  baseCurrency: string;
  businessUnitId?: string;
  settledIso: string;
}): JournalLineInput[] {
  const { diffMinor, label, baseCurrency, businessUnitId, settledIso } = params;

  if (diffMinor > 0n) {
    return [{ accountCode: NOMINAL_CODES.FX_REALIZED_GAIN, description: `${label} gain`, currencyCode: baseCurrency, debitBaseMinor: 0n, creditBaseMinor: diffMinor, businessUnitId, cashSettledAt: settledIso }];
  }

  if (diffMinor < 0n) {
    return [{ accountCode: NOMINAL_CODES.FX_REALIZED_LOSS, description: `${label} loss`, currencyCode: baseCurrency, debitBaseMinor: -diffMinor, creditBaseMinor: 0n, businessUnitId, cashSettledAt: settledIso }];
  }

  return [];
}
