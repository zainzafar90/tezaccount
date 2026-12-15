import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import { invoiceUnitSlices, salesInvoices, supplierBills, type TezAccountTx } from '@tezaccount/db';
import { DomainError } from '../../infra/errors.js';
import { groupSlicesByDocument } from './pdc-settlement-ap.js';

/* Caller must already hold customer and supplier locks. */
export async function lockContraOpenDocumentsTx(
  tx: TezAccountTx,
  params: { customerId: string; supplierId: string; invoiceId?: string; billId?: string; baseCurrency: string }
) {
  const openInvoices = params.invoiceId
    ? await tx
        .select()
        .from(salesInvoices)
        .where(and(eq(salesInvoices.id, params.invoiceId), eq(salesInvoices.customerId, params.customerId)))
        .for('update')
    : await tx
        .select()
        .from(salesInvoices)
        .where(and(eq(salesInvoices.customerId, params.customerId), gt(salesInvoices.balanceDueMinor, 0n)))
        .orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id))
        .for('update');
  const openBills = params.billId
    ? await tx
        .select()
        .from(supplierBills)
        .where(and(eq(supplierBills.id, params.billId), eq(supplierBills.supplierId, params.supplierId)))
        .for('update')
    : await tx
        .select()
        .from(supplierBills)
        .where(
          and(
            eq(supplierBills.supplierId, params.supplierId),
            eq(supplierBills.docType, 'VI'),
            eq(supplierBills.currencyCode, params.baseCurrency),
            gt(supplierBills.balanceDueMinor, 0n)
          )
        )
        .orderBy(asc(supplierBills.billDate), asc(supplierBills.id))
        .for('update');

  if (openBills.some((b) => b.currencyCode.toUpperCase() !== params.baseCurrency)) {
    throw new DomainError(
      `Cross-currency contra payments are not supported; only ${params.baseCurrency} bills can be offset`,
      400,
      'CROSS_CURRENCY_CONTRA_FORBIDDEN'
    );
  }

  return { openInvoices, openBills };
}

export async function lockContraSlicesTx(
  tx: TezAccountTx,
  openInvoices: { id: string }[],
  openBills: { id: string }[]
) {
  const siSlices = await tx
    .select()
    .from(invoiceUnitSlices)
    .where(and(eq(invoiceUnitSlices.documentType, 'SI'), inArray(invoiceUnitSlices.documentId, openInvoices.map((i) => i.id))))
    .orderBy(asc(invoiceUnitSlices.id))
    .for('update');
  const viSlices = await tx
    .select()
    .from(invoiceUnitSlices)
    .where(and(eq(invoiceUnitSlices.documentType, 'VI'), inArray(invoiceUnitSlices.documentId, openBills.map((b) => b.id))))
    .orderBy(asc(invoiceUnitSlices.id))
    .for('update');

  return { siSliceMap: groupSlicesByDocument(siSlices), viSliceMap: groupSlicesByDocument(viSlices) };
}
