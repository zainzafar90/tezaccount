import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { accounts, journalEntries, journalLines, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';

export async function queryNominalActivitySqlTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    businessUnitId?: string;
    fromDate?: string;
    toDate?: string;
    excludeBankAccounts?: boolean;
    unitNameById: Map<string, string>;
    limit?: number;
    offset?: number;
  }
) {
  const filters = [
    eq(journalLines.organizationId, params.organizationId),
    eq(journalEntries.organizationId, params.organizationId),
    eq(accounts.organizationId, params.organizationId),
    inArray(journalEntries.status, ['posted', 'reversed']),
  ];

  if (params.businessUnitId) {
    filters.push(eq(journalLines.businessUnitId, params.businessUnitId));
  }

  if (params.fromDate) {
    filters.push(gte(journalEntries.entryDate, params.fromDate));
  }

  if (params.toDate) {
    filters.push(lte(journalEntries.entryDate, params.toDate));
  }

  if (params.excludeBankAccounts) {
    filters.push(eq(accounts.isBankOrCash, false));
  }

  const [[countRow], rawRows] = await Promise.all([
    tx
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
      .where(and(...filters)),
    tx
      .select({
        entryId: journalEntries.id, voucherType: journalEntries.voucherType, voucherNo: journalEntries.voucherNo,
        date: journalEntries.entryDate, reference: journalEntries.reference, memo: journalEntries.memo,
        accountCode: accounts.code, accountName: accounts.name, businessUnitId: journalLines.businessUnitId,
        description: journalLines.description, debit: journalLines.debitBaseMinor, credit: journalLines.creditBaseMinor,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
      .where(and(...filters))
      .orderBy(desc(journalEntries.createdAt), desc(journalEntries.id), asc(journalLines.lineNo))
      .limit(params.limit ?? 60)
      .offset(params.offset ?? 0),
  ]);

  return {
    totalCount: countRow?.cnt ?? 0,
    rows: rawRows.map((r) => ({
      entryId: r.entryId, voucherType: r.voucherType, voucherNo: r.voucherNo,
      date: r.date, reference: r.reference ?? '', accountCode: r.accountCode, accountName: r.accountName,
      businessUnitName: r.businessUnitId ? (params.unitNameById.get(r.businessUnitId) ?? 'Shared') : 'Shared',
      description: r.description ?? r.memo ?? '', debit: minorToNumber(r.debit), credit: minorToNumber(r.credit),
    })),
  };
}
