import { authorizeQuotationTx } from './quotation-billing-application.js';
import { and, asc, eq } from 'drizzle-orm';
import { quotationMachine, transition, type QuotationDocStatus } from '@tezaccount/accounting-core';
import {
  auditLogs,
  salesOrderLines,
  salesOrders,
  withTenantTx,
  type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { assertActiveBusinessUnitsTx } from '../ledger/journal-dimensions.js';
import { assertDateNotLockedTx } from '../ledger/lock-date.helper.js';
import { assertBaseCurrencySalesDocTx, type InvoicePriceActor } from './invoice-guard.helper.js';

export { convertSalesOrderToInvoice } from './sales-order-invoice.service.js';
export { dispatchSalesOrderGdn } from './sales-order-dispatch.service.js';

export async function convertQuoteToSalesOrder(
  db: TezAccountDb,
  params: InvoicePriceActor & { organizationId: string; quoteId: string; billingRequestId?: string; idempotencyKey?: string }
) {
  return withTenantTx(db, params.organizationId, async (tx) => {
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId: params.organizationId,
      scope: 'POST:/api/sales/quotes/convert',
      idempotencyKey: params.idempotencyKey,
      requestPayload: {
        quoteId: params.quoteId,
        ...params.billingRequestId ? { billingRequestId: params.billingRequestId, actorId: params.actorId } : {},
      },
      statusCode: 201,
      execute: async () => {
        const [quote] = await tx.select().from(salesOrders)
          .where(and(eq(salesOrders.id, params.quoteId), eq(salesOrders.organizationId, params.organizationId))).for('update');

        if (!quote || quote.docType !== 'SQ') {
          throw new NotFoundError('Sales quotation not found');
        }

        await assertBaseCurrencySalesDocTx(tx, params.organizationId, quote.currencyCode);

        const qLines = await tx.select().from(salesOrderLines)
          .where(and(eq(salesOrderLines.orderId, quote.id), eq(salesOrderLines.organizationId, params.organizationId)))
          .orderBy(asc(salesOrderLines.lineNo));

        if (qLines.length === 0) {
          throw new DomainError('Quotation has no line items to convert', 400, 'EMPTY_QUOTE');
        }

        const nextQuoteStatus = transition(quotationMachine, quote.status as QuotationDocStatus, 'CONVERT', {
          lineCount: qLines.length,
        }).to;

        await assertDateNotLockedTx(tx, params.organizationId, params.actorId, quote.docDate);

        const approval = await authorizeQuotationTx(tx, quote, qLines, params);
        const lines = approval?.lines ?? qLines;

        await assertActiveBusinessUnitsTx(tx, params.organizationId, lines.map((l) => l.businessUnitId));

        const defaults = await resolveTenantDefaultsTx(tx, params.organizationId);
        const branchId = quote.branchId ?? defaults.branchId;
        const soNumber = await nextDocumentNumberTx(tx, params.organizationId, branchId, 'SO', quote.docDate);
        const [so] = await tx.insert(salesOrders).values({
          organizationId: params.organizationId, branchId, docType: 'SO', docNumber: soNumber,
          sourceQuoteId: quote.id, customerId: quote.customerId, salespersonId: quote.salespersonId,
          docDate: quote.docDate, dueDate: quote.dueDate, reference: quote.reference, currencyCode: quote.currencyCode,
          exchangeRate: quote.exchangeRate, totalMinor: lines.reduce((total, line) => total + line.lineTotalMinor, 0n), status: 'approved', notes: quote.notes,
        }).returning();

        if (!so) {
          throw new DomainError('Failed to create linked sales order', 500, 'SO_CREATE_FAILED');
        }

        await tx.insert(salesOrderLines).values(
          lines.map((l) => ({
            organizationId: params.organizationId, orderId: so.id, lineNo: l.lineNo,
            productId: l.productId, businessUnitId: l.businessUnitId, qtyOrdered: l.qtyOrdered,
            unitPriceMinor: l.unitPriceMinor, discountBps: l.discountBps, taxBps: l.taxBps, lineTotalMinor: l.lineTotalMinor,
          }))
        );
        await approval?.apply(so.id);
        await tx.update(salesOrders).set({ status: nextQuoteStatus, version: quote.version + 1, updatedAt: new Date() }).where(eq(salesOrders.id, quote.id));
        await tx.insert(auditLogs).values({
          organizationId: params.organizationId, actorId: params.actorId, eventType: 'convert',
          entityType: 'sales_quotation', entityId: quote.id, diffJson: { from: quote.docNumber, toOrder: soNumber },
        });

        return { order: { id: so.id, docNumber: soNumber, sourceQuoteNumber: quote.docNumber, total: minorToNumber(so.totalMinor), status: so.status } };
      },
    });

    return { ...result, replayed };
  });
}
