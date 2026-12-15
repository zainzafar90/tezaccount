import { historicalDocument } from '../ledger/historical-document.js';
import { and, asc, desc, eq, inArray, ne, notInArray, or, sql } from 'drizzle-orm';
import {
  businessUnits, claims, customers, invoiceUnitSlices, products, salesInvoiceLines, salesInvoices,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { diffDaysIso } from '@tezaccount/accounting-core';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import { escapeLikeToken } from '../../infra/pagination.helper.js';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { queryPartyBalancesAsOfTx } from '../ledger/party-ledger.query.js';
import { soldProductFields } from './sales-invoice-detail.query.js';

const QTY_SCALE = 10_000n;

function fromScaledQty(scaled: bigint): number {
  return Number(scaled) / Number(QTY_SCALE);
}

function computeWarrantyInfo(todayIso: string, claimExpiresAt: string | null) {
  if (!claimExpiresAt) {
    return { warrantyDaysLeft: null, warrantyStatus: 'none' as const };
  }

  const warrantyDaysLeft = diffDaysIso(todayIso, claimExpiresAt);

  return { warrantyDaysLeft, warrantyStatus: warrantyDaysLeft >= 0 ? ('in_warranty' as const) : ('expired' as const) };
}

export async function listReturnableInvoiceLines(
  db: TezAccountDb,
  organizationId: string,
  opts?: { customerId?: string; productId?: string; invoiceId?: string; lineId?: string; q?: string; limit?: number }
) {
  const limit = Math.min(Math.max(opts?.limit ?? 40, 1), 100);
  const q = (opts?.q ?? '').trim();
  const todayIso = todayIsoDate();

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const clauses = [
        eq(salesInvoices.organizationId, organizationId),
        eq(salesInvoices.docType, 'SI'),
        notInArray(salesInvoices.status, ['draft', 'pending_approval', 'voided']),
        sql`${salesInvoiceLines.creditedQtyBase} < ${salesInvoiceLines.qtyBase}`,
      ];

      if (opts?.customerId) {
        clauses.push(eq(salesInvoices.customerId, opts.customerId));
      }

      if (opts?.lineId) {
        clauses.push(eq(salesInvoiceLines.id, opts.lineId));
      }

      if (opts?.productId) {
        clauses.push(eq(salesInvoiceLines.productId, opts.productId));
      }

      if (opts?.invoiceId) {
        clauses.push(eq(salesInvoices.id, opts.invoiceId));
      }

      if (q) {
        const esc = `%${escapeLikeToken(q.toLowerCase())}%`;

        const searchable = [
          salesInvoices.invoiceNumber, sql`COALESCE(${salesInvoices.reference}, '')`, salesInvoiceLines.soldProductCode,
          salesInvoiceLines.soldProductName, salesInvoiceLines.serialNumber, products.code, products.name, customers.businessName,
        ];

        clauses.push(or(...searchable.map((col) => sql`LOWER(${col}) LIKE ${esc} ESCAPE '\\'`)) ?? sql`TRUE`);
      }

      const claimed = tx
        .select({ lineId: claims.sourceInvoiceLineId, qty: sql<string>`sum(${claims.qtyBase})`.as('claimed_qty') })
        .from(claims)
        .where(and(eq(claims.organizationId, organizationId), ne(claims.claimStatus, 'rejected')))
        .groupBy(claims.sourceInvoiceLineId)
        .as('claimed');

      clauses.push(sql`${salesInvoiceLines.qtyBase} > ${salesInvoiceLines.creditedQtyBase} + coalesce(${claimed.qty}, 0)`);

      const imported = historicalDocument(organizationId, salesInvoices.journalEntryId);
      const matches = await tx
        .select({
          historical: imported, lineId: salesInvoiceLines.id, invoiceId: salesInvoices.id, invoiceNumber: salesInvoices.invoiceNumber,
          invoiceDate: salesInvoices.invoiceDate, reference: salesInvoices.reference, invoiceStatus: salesInvoices.status,
          invoiceTotalMinor: salesInvoices.totalMinor, invoiceBalanceDueMinor: salesInvoices.balanceDueMinor,
          customerId: customers.id, customerName: customers.businessName, customerAccountNumber: customers.accountNumber,
          productId: products.id, serialNumber: salesInvoiceLines.serialNumber, ...soldProductFields,
          businessUnitId: salesInvoiceLines.businessUnitId, divisionName: businessUnits.name,
          claimedQty: claimed.qty,
          qtyBase: salesInvoiceLines.qtyBase, creditedQtyBase: salesInvoiceLines.creditedQtyBase,
          lineTotalMinor: salesInvoiceLines.lineTotalMinor, claimExpiresAt: salesInvoiceLines.claimExpiresAt,
        })
        .from(salesInvoiceLines)
        .innerJoin(salesInvoices, and(eq(salesInvoices.organizationId, organizationId), eq(salesInvoices.id, salesInvoiceLines.invoiceId)))
        .innerJoin(customers, and(eq(customers.organizationId, organizationId), eq(customers.id, salesInvoices.customerId)))
        .innerJoin(products, and(eq(products.organizationId, organizationId), eq(products.id, salesInvoiceLines.productId)))
        .leftJoin(businessUnits, and(eq(businessUnits.organizationId, organizationId), eq(businessUnits.id, salesInvoiceLines.businessUnitId)))
        .leftJoin(claimed, eq(claimed.lineId, salesInvoiceLines.id))
        .where(and(...clauses))
        .orderBy(asc(imported), sql`CASE WHEN ${salesInvoices.balanceDueMinor} > 0 THEN 0 ELSE 1 END`, desc(salesInvoices.invoiceDate), desc(salesInvoices.createdAt), asc(salesInvoiceLines.lineNo), asc(salesInvoiceLines.id))
        .limit(limit);

      const candidateRows = matches.filter(row => !row.historical);

      if (candidateRows.length === 0) {
        return { lines: [], ...(matches.length ? { historical: true } : {}) };
      }

      const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, organizationId);
      const partyIds = [...new Set(candidateRows.map(row => row.customerId))];
      const balances = await queryPartyBalancesAsOfTx(tx, organizationId, 'customer', undefined, partyIds);
      const invIds = [...new Set(candidateRows.map((r) => r.invoiceId))];
      const sliceRows = await tx
        .select({ documentId: invoiceUnitSlices.documentId, businessUnitId: invoiceUnitSlices.businessUnitId, remainingAmountMinor: invoiceUnitSlices.remainingAmountMinor })
        .from(invoiceUnitSlices)
        .where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'SI'), inArray(invoiceUnitSlices.documentId, invIds)));
      const sliceRemainingByKey = new Map(sliceRows.map((s) => [`${s.documentId}::${s.businessUnitId}`, s.remainingAmountMinor]));
      const lines = [];

      for (const row of candidateRows) {
        const soldScaled = toMinor(row.qtyBase, 4);
        const creditedScaled = toMinor(row.creditedQtyBase, 4);
        const claimedScaled = toMinor(row.claimedQty ?? '0', 4);
        const returnableScaled = soldScaled - creditedScaled - claimedScaled;

        if (returnableScaled <= 0n) {
          continue;
        }

        const qtySold = fromScaledQty(soldScaled);
        const unitNetRate = minorToNumber((row.lineTotalMinor * QTY_SCALE + soldScaled / 2n) / soldScaled);
        const sliceRemMinor = sliceRemainingByKey.get(`${row.invoiceId}::${row.businessUnitId}`) ?? row.invoiceBalanceDueMinor;

        lines.push({
          lineId: row.lineId, invoiceId: row.invoiceId, invoiceNumber: row.invoiceNumber, invoiceDate: row.invoiceDate,
          reference: row.reference ?? '', invoiceStatus: row.invoiceStatus, invoiceTotal: minorToNumber(row.invoiceTotalMinor),
          invoiceBalanceDue: minorToNumber(row.invoiceBalanceDueMinor), invoiceBalanceDueMinor: row.invoiceBalanceDueMinor.toString(),
          customerId: row.customerId, customerName: row.customerName,
          lineTotalMinor: row.lineTotalMinor.toString(), unitSliceRemainingMinor: sliceRemMinor.toString(), baseDigits,
          customerBalanceMinor: (balances.get(row.customerId) ?? 0n).toString(),
          customerAccountNumber: row.customerAccountNumber, productId: row.productId, productCode: row.productCode,
          productName: row.productName, serialNumber: row.serialNumber, businessUnitId: row.businessUnitId, divisionName: row.divisionName ?? 'General',
          unitSliceRemaining: minorToNumber(sliceRemMinor),
          qtySold, qtyCredited: fromScaledQty(creditedScaled), qtyClaimed: fromScaledQty(claimedScaled),
          returnableQty: fromScaledQty(returnableScaled), unitNetRate, claimExpiresAt: row.claimExpiresAt ?? null,
          ...computeWarrantyInfo(todayIso, row.claimExpiresAt ?? null),
        });
      }

      return { lines };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
