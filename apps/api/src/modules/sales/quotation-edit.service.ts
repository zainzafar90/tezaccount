import { and, eq } from 'drizzle-orm';
import { quotationMachine, transition, type QuotationDocStatus } from '@tezaccount/accounting-core';
import { auditLogs, salesOrderLines, salesOrders, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber, type UpdateQuotationInput } from '@tezaccount/shared';
import { NotFoundError, StateConflictError } from '../../infra/errors.js';
import { assertDateNotLockedTx } from '../ledger/lock-date.helper.js';
import type { InvoicePriceActor } from './invoice-guard.helper.js';
import { insertSalesPipelineLinesTx, priceSalesPipelineLinesTx, salesPipelineLineDtos } from './sales-pipeline-create.helper.js';

function lockQuoteTx(tx: TezAccountTx, organizationId: string, quoteId: string) {
  return tx.select().from(salesOrders)
    .where(and(eq(salesOrders.organizationId, organizationId), eq(salesOrders.id, quoteId), eq(salesOrders.docType, 'SQ')))
    .for('update');
}

export async function updateSalesQuotation(
  db: TezAccountDb,
  input: UpdateQuotationInput & InvoicePriceActor & { organizationId: string; quoteId: string }
) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const [quote] = await lockQuoteTx(tx, input.organizationId, input.quoteId);

    if (!quote) {
      throw new NotFoundError(`Sales quotation not found: ${input.quoteId}`);
    }

    const nextStatus = transition(quotationMachine, quote.status as QuotationDocStatus, 'EDIT', { lineCount: input.lines.length }).to;

    if (quote.version !== input.expectedVersion) {
      throw new StateConflictError('Quotation was modified by another action; reload and retry', 'STALE_VERSION');
    }

    await assertDateNotLockedTx(tx, input.organizationId, input.actorId, input.docDate);

    const { customer, prepared, totalMinor } = await priceSalesPipelineLinesTx(tx, {
      organizationId: input.organizationId, actorId: input.actorId, isOrgAdmin: input.isOrgAdmin, permissions: input.permissions,
      customerId: input.customerId, salespersonId: input.salespersonId,
      lines: input.lines.map((l) => ({ ...l, itemDiscountPct: l.discountPct, taxPct: l.taxRatePct })),
    });

    await tx.delete(salesOrderLines).where(and(eq(salesOrderLines.organizationId, input.organizationId), eq(salesOrderLines.orderId, quote.id)));
    await insertSalesPipelineLinesTx(tx, input.organizationId, quote.id, prepared);

    const nextVersion = quote.version + 1;
    const reference = input.reference?.trim() || null;

    await tx
      .update(salesOrders)
      .set({
        customerId: customer.id, salespersonId: input.salespersonId ?? null, docDate: input.docDate, dueDate: input.dueDate ?? null,
        reference, totalMinor, status: nextStatus, notes: input.notes ?? null, version: nextVersion, updatedAt: new Date(),
      })
      .where(and(eq(salesOrders.organizationId, input.organizationId), eq(salesOrders.id, quote.id)));

    await tx.insert(auditLogs).values({
      organizationId: input.organizationId, actorId: input.actorId, eventType: 'edit', entityType: 'sales_quotation', entityId: quote.id,
      diffJson: { docNumber: quote.docNumber, version: nextVersion, totalMinor: totalMinor.toString(), lineCount: prepared.length },
    });

    return {
      quotation: {
        id: quote.id, docNumber: quote.docNumber, reference: reference ?? '', status: nextStatus, version: nextVersion,
        total: minorToNumber(totalMinor), totalMinor: totalMinor.toString(), lines: salesPipelineLineDtos(prepared),
      },
    };
  });
}

export async function transitionSalesQuotationStatus(
  db: TezAccountDb,
  params: { organizationId: string; quoteId: string; action: 'reject' | 'reopen'; actorId?: string }
) {
  return withTenantTx(db, params.organizationId, async (tx) => {
    const [quote] = await lockQuoteTx(tx, params.organizationId, params.quoteId);

    if (!quote) {
      throw new NotFoundError(`Sales quotation not found: ${params.quoteId}`);
    }

    const event = params.action === 'reject' ? 'REJECT' : 'REOPEN';
    const nextStatus = transition(quotationMachine, quote.status as QuotationDocStatus, event, {}).to;
    const nextVersion = quote.version + 1;

    await tx
      .update(salesOrders)
      .set({ status: nextStatus, version: nextVersion, updatedAt: new Date() })
      .where(and(eq(salesOrders.organizationId, params.organizationId), eq(salesOrders.id, quote.id)));

    await tx.insert(auditLogs).values({
      organizationId: params.organizationId, actorId: params.actorId, eventType: params.action, entityType: 'sales_quotation', entityId: quote.id,
      diffJson: { docNumber: quote.docNumber, from: quote.status, to: nextStatus, version: nextVersion },
    });

    return { quotation: { id: quote.id, docNumber: quote.docNumber, status: nextStatus, version: nextVersion } };
  });
}
