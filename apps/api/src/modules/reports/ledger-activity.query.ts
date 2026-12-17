import { buildTrialBalanceFromTotals, type SqlTbAccountMeta } from '../ledger/ledger-sql-aggregate.helper.js';
import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { CASH_BASIS_VOUCHER_TYPES, forEachSettledCashLine } from '@tezaccount/accounting-core';
import { accounts, journalEntries as entry, journalLines as line, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { buildCashSettlementLinksTx } from '../ledger/cash-basis-links.js';
import { matchesSelection } from './report-selection.js';
import { groupRows, reportPeriod, reportResult } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';

type Account = Pick<SqlTbAccountMeta, 'id' | 'name' | 'code' | 'isBankOrCash'>;

async function activityAccounts(tx: TezAccountTx, req: ReportRunRequest, canViewBanks: boolean, catalog?: Account[]) {
  const filter = and(
    matchesSelection(accounts.id, req.nominalId, req.nominalIds),
    matchesSelection(accounts.sectionId, req.sectionId, req.sectionIds)
  );
  const rows = catalog && !filter ? catalog : await tx.select({
    id: accounts.id, name: accounts.name, code: accounts.code, isBankOrCash: accounts.isBankOrCash,
    selected: filter ? sql<boolean>`${filter}` : sql<boolean>`true`,
  }).from(accounts).where(eq(accounts.organizationId, req.organizationId));
  const byId = new Map(rows.map(a => [a.id, a]));
  const visible = rows.filter(a => (canViewBanks || !a.isBankOrCash) && (!('selected' in a) || a.selected));
  const scope = visible.length === rows.length ? undefined : sql`${line.accountId} = ANY(${sql.param(visible.map(a => a.id))}::uuid[])`;

  return { byId, scope };
}

export async function ledgerActivityLines(tx: TezAccountTx, req: ReportRunRequest, canViewBanks: boolean, catalog?: Account[]) {
  const org = req.organizationId;
  const cash = req.basis === 'cash';
  const links = cash ? await buildCashSettlementLinksTx(tx, org, req) : [];
  const settlements = new Map(links.map(l => [l.journalEntryId, l]));
  const settled = links.length ? sql`${entry.id} = ANY(${sql.param([...settlements.keys()])}::uuid[])` : undefined;
  const period = reportPeriod(entry.entryDate, req);
  const cashOnly = or(isNotNull(line.cashSettledAt), inArray(entry.voucherType, [...CASH_BASIS_VOUCHER_TYPES]));
  const { byId, scope } = await activityAccounts(tx, req, canViewBanks, catalog);
  const match = and(
    scope,
    matchesSelection(line.businessUnitId, req.businessUnitId, req.businessUnitIds),
    req.branchId ? eq(line.branchId, req.branchId) : undefined,
    matchesSelection(line.projectId, req.projectId, req.projectIds),
  );
  const activity = await tx.select({
    accountId: line.accountId,
    selected: match ? sql<boolean>`${match}` : sql<boolean>`true`,
    businessUnitId: line.businessUnitId, projectId: line.projectId,
    journalEntryId: entry.id, entryDate: entry.entryDate, voucherNo: entry.voucherNo, voucherType: entry.voucherType,
    currency: entry.currencyCode, rate: entry.exchangeRate, reversal: entry.reversalOfEntryId,
    createdAt: entry.createdAt, postedAt: entry.postedAt,
    reference: entry.reference, memo: entry.memo, status: entry.status, description: line.description,
    debitBaseMinor: line.debitBaseMinor, creditBaseMinor: line.creditBaseMinor,
  }).from(line)
    .innerJoin(entry, and(eq(entry.organizationId, org), eq(entry.id, line.journalEntryId)))
    .where(and(
      eq(line.organizationId, org), inArray(entry.status, ['posted', 'reversed']),
      cash ? or(settled, and(period, match, cashOnly)) : and(period, match)
    )).orderBy(entry.entryDate, entry.createdAt, entry.id, line.lineNo);

  const rows = activity.flatMap(row => {
    const account = byId.get(row.accountId);

    return account ? [{ ...row, code: account.code, account: account.name }] : [];
  });

  if (!links.length) {
    return rows;
  }

  return groupRows(rows, row => row.journalEntryId).flatMap(group => {
    const settlement = settlements.get(group[0].journalEntryId);

    if (!settlement) {
      return group;
    }

    const lines = group.map(row => ({
      row, accountCode: row.code, debitBaseMinor: row.debitBaseMinor, creditBaseMinor: row.creditBaseMinor,
      businessUnitId: row.businessUnitId ?? undefined, projectId: row.projectId ?? undefined,
    }));
    const scaled: typeof rows = [];

    /* Filter after balancing the entire voucher. */
    forEachSettledCashLine(lines, settlement, ({ row }, debitBaseMinor, creditBaseMinor) => {
      if (row.selected && (debitBaseMinor || creditBaseMinor)) {
        scaled.push({ ...row, debitBaseMinor, creditBaseMinor });
      }
    });

    return scaled;
  });
}

export async function cashTrialBalance(tx: TezAccountTx, req: ReportRunRequest, acctRows: SqlTbAccountMeta[], canViewBanks: boolean) {
  const rows = await ledgerActivityLines(tx, req, canViewBanks, acctRows);
  const totals = new Map<string, { dr: bigint; cr: bigint }>();

  for (const row of rows) {
    const current = totals.get(row.accountId) ?? { dr: 0n, cr: 0n };

    current.dr += row.debitBaseMinor;
    current.cr += row.creditBaseMinor;
    totals.set(row.accountId, current);
  }

  return { ...buildTrialBalanceFromTotals(acctRows, totals, !canViewBanks), basis: 'cash' as const };
}

export async function buildLedgerActivityReport(
  tx: TezAccountTx, req: ReportRunRequest, variant: string, canViewBanks: boolean
): Promise<ReportExecutionResult> {
  const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, req.organizationId);
  const filteredLines = await ledgerActivityLines(tx, req, canViewBanks);
  const money = (minor: bigint) => minorToNumber(minor, baseDigits);
  const dateColumn = { key: 'date', label: req.basis === 'cash' ? 'Voucher Date' : 'Date', type: 'string' as const };

  if (variant === 'journal_day_book') {
    const rows = groupRows(filteredLines, l => l.journalEntryId).map(group => {
      const je = group[0];

      return {
        date: je.entryDate ?? '', voucher: je.voucherNo ?? '', type: je.voucherType ?? '', reference: je.reference ?? '',
        memo: je.memo ?? '', lines: group.length, totalDebit: money(group.reduce((sum, l) => sum + l.debitBaseMinor, 0n)),
        totalCredit: money(group.reduce((sum, l) => sum + l.creditBaseMinor, 0n)),
        status: je.status ?? '', currency: je.currency, rate: je.rate, reversal: je.reversal ? 'Yes' : 'No',
        createdAt: je.createdAt.toISOString(), postedAt: je.postedAt?.toISOString() ?? null,
      };
    });

    return reportResult(req, { title: 'Journal Day Book (Voucher Summary)', presetName: req.presetName ?? 'Journal Day Book' }, [
      dateColumn, { key: 'voucher', label: 'Voucher #', type: 'string' }, { key: 'type', label: 'Type', type: 'string' },
      { key: 'reference', label: 'Reference', type: 'string' }, { key: 'memo', label: 'Memo', type: 'string' },
      { key: 'lines', label: 'Lines', type: 'number' }, { key: 'totalDebit', label: 'Total Debit', type: 'number' },
      { key: 'totalCredit', label: 'Total Credit', type: 'number' }, { key: 'status', label: 'Status', type: 'string' },
      { key: 'currency', label: 'Currency' }, { key: 'rate', label: 'Exchange Rate' },
      { key: 'reversal', label: 'Reversal' }, { key: 'createdAt', label: 'Created (UTC)' }, { key: 'postedAt', label: 'Posted (UTC)' },
    ], rows, { vouchers: rows.length });
  }

  const rows = filteredLines.map(l => ({
    date: l.entryDate, voucher: l.voucherNo, code: l.code, account: l.account, description: l.description ?? l.memo ?? '',
    debit: money(l.debitBaseMinor), credit: money(l.creditBaseMinor),
  }));
  const empty = rows.length === 0;

  return reportResult(req, {
    title: 'General Ledger — Nominal Activities', presetName: req.presetName ?? 'Nominal Activities',
    nextStepHint: empty ? 'Widen the date filter or post a voucher to populate ledger activity.' : undefined,
    hintCode: empty ? 'ledger_activity' : undefined,
  }, [
    dateColumn, { key: 'voucher', label: 'Voucher', type: 'string' }, { key: 'code', label: 'Code', type: 'string' },
    { key: 'account', label: 'Account', type: 'string' }, { key: 'description', label: 'Description', type: 'string' },
    { key: 'debit', label: 'Debit', type: 'number' }, { key: 'credit', label: 'Credit', type: 'number' },
  ], rows, { lines: rows.length });
}
