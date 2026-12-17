import type { ProfitAndLossReport, TrialBalanceReport, TrialBalanceRow } from '@tezaccount/accounting-core';
import type { TezAccountTx } from '@tezaccount/db';
import type { AccountCategory, MinorUnits } from '@tezaccount/shared';
import { queryHybridAccountTotalsTx } from './ledger-month-snapshots.helper.js';

export interface SqlTbAccountMeta {
  id: string;
  code: string;
  name: string;
  category: string;
  isBankOrCash: boolean;
}

export function buildTrialBalanceFromTotals(
  acctRows: SqlTbAccountMeta[],
  totalsByAcctId: ReadonlyMap<string, { dr: bigint; cr: bigint }>,
  excludeBankAccounts = false
): TrialBalanceReport {
  const totalsByCode = new Map<string, { dr: MinorUnits; cr: MinorUnits; name: string; category: AccountCategory }>();

  for (const acct of acctRows) {
    if (excludeBankAccounts && acct.isBankOrCash) {
      continue;
    }

    const t = totalsByAcctId.get(acct.id);

    if (t) {
      totalsByCode.set(acct.code, { dr: t.dr, cr: t.cr, name: acct.name, category: acct.category as AccountCategory });
    }
  }

  let totalGrossDebitMinor = 0n;
  let totalGrossCreditMinor = 0n;
  let totalClosingDebitMinor = 0n;
  let totalClosingCreditMinor = 0n;
  const rows: TrialBalanceRow[] = [];

  for (const [code, item] of [...totalsByCode.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const net = item.dr - item.cr;
    const netDebitMinor = net > 0n ? net : 0n;
    const netCreditMinor = net < 0n ? -net : 0n;

    totalGrossDebitMinor += item.dr;
    totalGrossCreditMinor += item.cr;
    totalClosingDebitMinor += netDebitMinor;
    totalClosingCreditMinor += netCreditMinor;
    rows.push({
      accountCode: code,
      accountName: item.name,
      category: item.category,
      grossDebitMinor: item.dr,
      grossCreditMinor: item.cr,
      netDebitMinor,
      netCreditMinor,
    });
  }

  return {
    basis: 'accrual',
    rows,
    totalGrossDebitMinor,
    totalGrossCreditMinor,
    totalClosingDebitMinor,
    totalClosingCreditMinor,
    isBalanced: totalGrossDebitMinor === totalGrossCreditMinor && totalClosingDebitMinor === totalClosingCreditMinor,
  };
}

export async function queryAccrualTrialBalanceSqlTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    acctRows: SqlTbAccountMeta[];
    fromDate?: string;
    toDate?: string;
    businessUnitId?: string;
    businessUnitIds?: string[];
    branchId?: string;
    projectId?: string;
    projectIds?: string[];
    excludeBankAccounts?: boolean;
    staleMonthsOut?: Set<string>;
  }
): Promise<TrialBalanceReport> {
  const hybrid = await queryHybridAccountTotalsTx(tx, {
    organizationId: params.organizationId,
    fromDate: params.fromDate,
    toDate: params.toDate,
    businessUnitId: params.businessUnitId,
    businessUnitIds: params.businessUnitIds,
    branchId: params.branchId,
    projectId: params.projectId,
    projectIds: params.projectIds,
  });

  if (params.staleMonthsOut) {
    for (const ym of hybrid.staleMonths) {
      params.staleMonthsOut.add(ym);
    }
  }

  return buildTrialBalanceFromTotals(params.acctRows, hybrid.totalsByAcctId, Boolean(params.excludeBankAccounts));
}

export function deriveProfitAndLossFromTb(tb: TrialBalanceReport, businessUnitId?: string): ProfitAndLossReport {
  let revenueMinor = 0n;
  let costOfSalesMinor = 0n;
  let operatingExpensesMinor = 0n;
  const lines: ProfitAndLossReport['lines'] = [];

  for (const row of tb.rows) {
    if (row.category === 'income') {
      const amount = row.netCreditMinor - row.netDebitMinor;

      revenueMinor += amount;
      lines.push({ accountCode: row.accountCode, accountName: row.accountName, category: 'income', amountMinor: amount });
    } else if (row.category === 'expense') {
      const amount = row.netDebitMinor - row.netCreditMinor;

      if (row.accountCode.startsWith('51')) {
        costOfSalesMinor += amount;
      } else {
        operatingExpensesMinor += amount;
      }

      lines.push({ accountCode: row.accountCode, accountName: row.accountName, category: 'expense', amountMinor: amount });
    }
  }

  return {
    basis: tb.basis,
    businessUnitId,
    revenueMinor,
    costOfSalesMinor,
    grossProfitMinor: revenueMinor - costOfSalesMinor,
    operatingExpensesMinor,
    netProfitMinor: revenueMinor - costOfSalesMinor - operatingExpensesMinor,
    lines,
  };
}
