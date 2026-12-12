import { and, eq, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { netLineCommission } from '@tezaccount/accounting-core';
import { claims, salesInvoiceLines as l, salesInvoices as i, type TezAccountTx } from '@tezaccount/db';
import { StateConflictError } from '../../infra/errors.js';
import { postedSaleStatuses } from './sales-credit-attribution.js';

interface NetSale {
  id: string;
  total: bigint;
}

interface Adjustment {
  credit: bigint;
  creditTax: bigint;
  allowance: bigint;
}

function zero() {
  return { credit: 0n, creditTax: 0n, allowance: 0n };
}

async function adjustments(tx: TezAccountTx, org: string, asOf: string, ids: string[]) {
  const included = sql`any(${sql.param(ids)}::uuid[])`;
  const credits = await tx.select({
    lineId: l.creditSourceLineId, amount: l.lineTotalMinor, tax: l.taxMinor,
  }).from(l).innerJoin(i, and(eq(i.id, l.invoiceId), eq(i.organizationId, org)))
    .where(and(eq(l.organizationId, org), eq(i.docType, 'SC'), inArray(i.status, postedSaleStatuses),
      lte(i.invoiceDate, asOf), sql`${l.creditSourceLineId} = ${included}`));
  const allowances = await tx.select({
    lineId: claims.sourceInvoiceLineId, amount: claims.approvedAmountMinor,
  }).from(claims).where(and(eq(claims.organizationId, org), ne(claims.claimStatus, 'rejected'),
    isNotNull(claims.journalEntryId), ne(claims.resolution, 'direct_swap'), lte(claims.claimDate, asOf),
    sql`${claims.sourceInvoiceLineId} = ${included}`));
  const amounts = new Map<string, Adjustment>();

  for (const { lineId, amount, tax } of credits) {
    if (lineId) {
      const previous = amounts.get(lineId) ?? zero();

      previous.credit += amount;
      previous.creditTax += tax;
      amounts.set(lineId, previous);
    }
  }

  for (const { lineId, amount } of allowances) {
    if (lineId) {
      const previous = amounts.get(lineId) ?? zero();

      previous.allowance += amount;
      amounts.set(lineId, previous);
    }
  }

  return amounts;
}

export async function netLineCommissions(tx: TezAccountTx, org: string, asOf: string, sales: NetSale[]) {
  const result = new Map<string, { total: bigint; basisMinor: bigint; commissionMinor: bigint }>();

  if (!sales.length) {
    return result;
  }

  const ids = sales.map(sale => sale.id);
  const lines = await tx.select({
    id: l.id, invoiceId: l.invoiceId, total: l.lineTotalMinor, tax: l.taxMinor,
    amount: l.commissionMinor, basis: l.commissionBasisMinor, taxBasis: l.commissionTaxBasis, rate: l.commissionRateBps,
  }).from(l).where(and(eq(l.organizationId, org), isNotNull(l.commissionSource),
    sql`${l.invoiceId} = any(${sql.param(ids)}::uuid[])`));

  if (!lines.length) {
    return result;
  }

  const offsets = await adjustments(tx, org, asOf, lines.map(line => line.id));

  for (const { id, invoiceId, total, tax, rate, amount, basis, taxBasis } of lines) {
    if (rate === null || amount === null || basis === null || (taxBasis !== 'inc_tax' && taxBasis !== 'ex_tax')) {
      throw new StateConflictError('Incomplete commission record');
    }

    const calc = netLineCommission({ total, tax, rate, amount, basis, taxBasis }, offsets.get(id) ?? zero());
    const previous = result.get(invoiceId);

    result.set(invoiceId, {
      total: (previous?.total ?? 0n) + calc.total,
      basisMinor: (previous?.basisMinor ?? 0n) + calc.basisMinor,
      commissionMinor: (previous?.commissionMinor ?? 0n) + calc.commissionMinor,
    });
  }

  for (const sale of sales) {
    const sum = result.get(sale.id);

    if (sum && sum.total !== sale.total) {
      throw new StateConflictError('Commission requires linked Sales Invoice lines for every adjustment');
    }
  }

  return result;
}
