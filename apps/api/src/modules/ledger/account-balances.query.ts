import { and, eq, inArray, sql } from 'drizzle-orm';
import { journalEntries, journalLines, type TezAccountTx } from '@tezaccount/db';
import {
  COST_SENSITIVE_NOMINAL_CODES,
  isCostOnlyJournalEntry,
  resolveEffectiveVoucherType,
} from './cost-mask.helper.js';

interface AccountBalance {
  balanceMinor: bigint;
  balanceTxnMinor: bigint;
  lineCount: number;
}

export async function queryAccountBalancesMapTx(
  tx: TezAccountTx,
  organizationId: string,
  accountIds?: string[]
): Promise<Map<string, AccountBalance>> {
  const filters = [
    eq(journalLines.organizationId, organizationId),
    inArray(journalEntries.status, ['posted', 'reversed']),
  ];

  if (accountIds && accountIds.length > 0) {
    filters.push(inArray(journalLines.accountId, accountIds));
  }

  const rows = await tx
    .select({
      accountId: journalLines.accountId,
      balanceMinor: sql<string>`COALESCE(SUM(${journalLines.debitBaseMinor} - ${journalLines.creditBaseMinor}), 0)`,
      balanceTxnMinor: sql<string>`COALESCE(SUM(${journalLines.debitTxnMinor} - ${journalLines.creditTxnMinor}), 0)`,
      lineCount: sql<number>`COUNT(*)::int`,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(...filters))
    .groupBy(journalLines.accountId);

  return new Map(
    rows.map((r) => [
      r.accountId,
      { balanceMinor: BigInt(r.balanceMinor), balanceTxnMinor: BigInt(r.balanceTxnMinor), lineCount: r.lineCount },
    ])
  );
}

export async function queryMaskedAccountBalancesMapTx(
  tx: TezAccountTx,
  organizationId: string,
  codeByAcctId: Map<string, string>
): Promise<Map<string, AccountBalance>> {
  const rows = await tx
    .select({
      entryId: journalEntries.id,
      voucherType: journalEntries.voucherType,
      reversalOfEntryId: journalEntries.reversalOfEntryId,
      accountId: journalLines.accountId,
      debit: journalLines.debitBaseMinor,
      credit: journalLines.creditBaseMinor,
      debitTxn: journalLines.debitTxnMinor,
      creditTxn: journalLines.creditTxnMinor,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(eq(journalLines.organizationId, organizationId), inArray(journalEntries.status, ['posted', 'reversed'])));
  const byEntry = new Map<string, { voucherType: string; reversalOfEntryId: string | null; lines: typeof rows }>();

  for (const r of rows) {
    const existing = byEntry.get(r.entryId) ?? { voucherType: r.voucherType, reversalOfEntryId: r.reversalOfEntryId, lines: [] };

    existing.lines.push(r);
    byEntry.set(r.entryId, existing);
  }

  const out = new Map<string, AccountBalance>();

  for (const entry of byEntry.values()) {
    const effectiveType = resolveEffectiveVoucherType(entry, byEntry);

    if (isCostOnlyJournalEntry(effectiveType, entry.lines.map((l) => codeByAcctId.get(l.accountId) ?? ''))) {
      continue;
    }

    for (const l of entry.lines) {
      const code = codeByAcctId.get(l.accountId) ?? '';

      if (COST_SENSITIVE_NOMINAL_CODES.has(code)) {
        continue;
      }

      const prev = out.get(l.accountId) ?? { balanceMinor: 0n, balanceTxnMinor: 0n, lineCount: 0 };

      out.set(l.accountId, {
        balanceMinor: prev.balanceMinor + l.debit - l.credit,
        balanceTxnMinor: prev.balanceTxnMinor + l.debitTxn - l.creditTxn,
        lineCount: prev.lineCount + 1,
      });
    }
  }

  return out;
}
