import { and, asc, eq, gte, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { claims, salesInvoices as i, type TezAccountTx } from '@tezaccount/db';
import { computeSalesCommission } from '@tezaccount/accounting-core';
import type { CommissionTaxBasis } from '@tezaccount/shared';
import { netLineCommissions } from './line-commissions.query.js';
import { creditedInvoiceId, postedSaleStatuses } from './sales-credit-attribution.js';

interface BasisPeriod {
  periodStart?: string;
  periodEnd?: string;
  accrualDate: string;
  employeeId?: string;
}

export async function netCommissionSales(tx: TezAccountTx, org: string, req: BasisPeriod, lock = false) {
  const query = tx.select({
    originalRate: i.salespersonRateBps, originalTax: i.commissionTaxBasis,
    id: i.id, date: i.invoiceDate, employee: i.salespersonId, total: i.totalMinor, tax: i.taxMinor,
  }).from(i).where(and(
    eq(i.organizationId, org), eq(i.origin, 'transaction'), eq(i.docType, 'SI'),
    req.employeeId ? eq(i.salespersonId, req.employeeId) : isNotNull(i.salespersonId), inArray(i.status, postedSaleStatuses),
    req.periodStart ? gte(i.invoiceDate, req.periodStart) : undefined,
    req.periodEnd ? lte(i.invoiceDate, req.periodEnd) : undefined, lte(i.invoiceDate, req.accrualDate)
  )).orderBy(asc(i.id));
  const sales = await (lock ? query.for('update') : query);
  const amounts = new Map(sales.map(row => [row.id, row]));
  const ids = [...amounts.keys()];

  if (ids.length) {
    const included = sql`any(${sql.param(ids)}::uuid[])`;
    const credits = await tx.select({
      source: creditedInvoiceId, total: i.totalMinor, tax: i.taxMinor,
    }).from(i).where(and(
      eq(i.organizationId, org), eq(i.docType, 'SC'), inArray(i.status, postedSaleStatuses),
      lte(i.invoiceDate, req.accrualDate), sql`${creditedInvoiceId} = ${included}`
    ));

    for (const credit of credits) {
      const sale = credit.source && amounts.get(credit.source);

      if (sale) {
        sale.total -= credit.total;
        sale.tax -= credit.tax;
      }
    }

    const allowances = await tx.select({ id: claims.sourceInvoiceId, amount: claims.approvedAmountMinor }).from(claims)
      .where(and(eq(claims.organizationId, org), ne(claims.claimStatus, 'rejected'),
        isNotNull(claims.journalEntryId), ne(claims.resolution, 'direct_swap'), lte(claims.claimDate, req.accrualDate),
        sql`${claims.sourceInvoiceId} = ${included}`));
    const approved = new Map<string, bigint>();

    for (const row of allowances) {
      if (row.id) {
        approved.set(row.id, (approved.get(row.id) ?? 0n) + row.amount);
      }
    }

    for (const [id, allowance] of approved) {
      const sale = amounts.get(id);

      if (sale && sale.total > 0n) {
        const remaining = sale.total > allowance ? sale.total - allowance : 0n;

        sale.tax = sale.tax * remaining / sale.total;
        sale.total = remaining;
      }
    }
  }

  const snapshots = await netLineCommissions(tx, org, req.accrualDate, sales);

  return sales.map(sale => ({ ...sale, saved: snapshots.get(sale.id) }));
}

export function periodCommission(
  sales: Awaited<ReturnType<typeof netCommissionSales>>,
  commissionRateBps: number,
  taxBasis: CommissionTaxBasis
) {
  let subtotalMinor = 0n;
  let taxMinor = 0n;
  let lineBasis = 0n;
  let lineAmount = 0n;
  let usesLineRates = false;

  for (const sale of sales) {
    if (sale.saved) {
      usesLineRates = true;
      lineBasis += sale.saved.basisMinor;
      lineAmount += sale.saved.commissionMinor;
    } else if (sale.originalRate !== null && (sale.originalTax === 'inc_tax' || sale.originalTax === 'ex_tax')) {
      const fixed = computeSalesCommission({
        subtotalMinor: sale.total - sale.tax, discountMinor: 0n, taxMinor: sale.tax,
        commissionRateBps: sale.originalRate, taxBasis: sale.originalTax,
      });

      usesLineRates ||= sale.originalRate !== commissionRateBps || sale.originalTax !== taxBasis;
      lineBasis += fixed.basisMinor;
      lineAmount += fixed.commissionMinor;
    } else {
      subtotalMinor += sale.total - sale.tax;
      taxMinor += sale.tax;
    }
  }

  const legacy = computeSalesCommission({ subtotalMinor, discountMinor: 0n, taxMinor, commissionRateBps, taxBasis });

  return { usesLineRates, basisMinor: legacy.basisMinor + lineBasis, commissionMinor: legacy.commissionMinor + lineAmount };
}
