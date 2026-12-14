import type { bankReconciliations } from '@tezaccount/db';
import { CURRENCY_BY_CODE, minorToNumber, toMinor } from '@tezaccount/shared';

interface BankLineAmounts {
  debitBaseMinor: bigint;
  creditBaseMinor: bigint;
  debitTxnMinor: bigint;
  creditTxnMinor: bigint;
}

export function parseSignedMinor(raw: string, digits = 2): bigint {
  const trimmed = raw.trim();
  const isNeg = trimmed.startsWith('-');
  const abs = toMinor(isNeg ? trimmed.slice(1) : trimmed, digits);

  return isNeg ? -abs : abs;
}

export function resolveBankCurrency(currencyCode: string, baseCurrency: string) {
  const acctCcy = currencyCode.toUpperCase();

  return { acctCcy, isForeign: acctCcy !== baseCurrency, digits: CURRENCY_BY_CODE.get(acctCcy)?.minorDigits ?? 2 };
}

export function sumBankLineNet(lines: BankLineAmounts[], isForeign: boolean): bigint {
  return lines.reduce((s, l) => s + (isForeign ? l.debitTxnMinor - l.creditTxnMinor : l.debitBaseMinor - l.creditBaseMinor), 0n);
}

export function mapReconciliationHistory(r: typeof bankReconciliations.$inferSelect, isForeign: boolean, digits: number) {
  return {
    id: r.id,
    statementDate: r.statementDate,
    currencyCode: r.currencyCode,
    statementMinor: (isForeign ? r.statementBalanceTxnMinor : r.statementBalanceMinor).toString(),
    differenceMinor: (isForeign ? r.differenceTxnMinor : r.differenceMinor).toString(),
    statementBalance: minorToNumber(isForeign ? r.statementBalanceTxnMinor : r.statementBalanceMinor, digits),
    bookBalance: minorToNumber(isForeign ? r.bookBalanceTxnMinor : r.bookBalanceMinor, digits),
    difference: minorToNumber(isForeign ? r.differenceTxnMinor : r.differenceMinor, digits),
    matchedCount: r.reconciledLineIds.length,
  };
}
