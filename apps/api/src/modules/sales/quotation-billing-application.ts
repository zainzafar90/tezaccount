import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { billingMachine, calculateDocumentLine, quotationExcess, transition } from '@tezaccount/accounting-core';
import {
  auditLogs, quotationBillingRequests as requests, quotationBillings as billed, salesInvoiceLines as il,
  salesInvoices as i, salesOrderLines as ol, salesOrders as q, type TezAccountTx,
} from '@tezaccount/db';
import { minorToDecimalString, toMinor } from '@tezaccount/shared';
import { currentPolicy, staleBilling } from './quotation-billing-context.js';
import { enforceChangePrice } from './quotation-billing.service.js';
import type { InvoicePriceActor } from './invoice-guard.helper.js';

type Line = typeof ol.$inferSelect;
type Quote = typeof q.$inferSelect;
type Request = typeof requests.$inferSelect;
type Actor = InvoicePriceActor & { organizationId: string; billingRequestId?: string };

function amendedLines(original: Line[], request?: Request) {
  if (!request) {
    return original;
  }

  const terms = original.map(l => ({ lineId: l.id, qty: l.qtyOrdered, unitPrice: minorToDecimalString(l.unitPriceMinor) }));

  if (quotationExcess(request.policy, terms, request.terms) !== request.outcome) {
    staleBilling();
  }

  return original.map(line => {
    const source = request.original.find(t => t.lineId === line.id);
    const term = request.terms.find(t => t.lineId === line.id);

    if (!term || !source || toMinor(source.qty, 4) !== toMinor(line.qtyOrdered, 4) || toMinor(source.unitPrice) !== line.unitPriceMinor) {
      staleBilling();
    }

    const unitPriceMinor = toMinor(term.unitPrice);
    const { netTotalMinor } = calculateDocumentLine({
      qty: Number(term.qty), unitPriceMinor, explicitLineDiscountBps: line.discountBps, taxRateBps: line.taxBps,
      itemDiscountBps: 0, customerDiscountBps: 0,
    });

    return { ...line, qtyOrdered: term.qty, unitPriceMinor, lineTotalMinor: netTotalMinor };
  });
}

export async function authorizeQuotationTx(tx: TezAccountTx, quote: Quote, original: Line[], actor: Actor) {
  const organizationId = quote.organizationId;
  const policy = await currentPolicy(tx, organizationId);
  const [request] = await tx.select().from(requests).where(and(
    eq(requests.organizationId, organizationId), eq(requests.quoteId, quote.id), eq(requests.quoteVersion, quote.version),
    eq(requests.policy, policy), inArray(requests.state, ['pending', 'authorized'])
  )).orderBy(desc(requests.createdAt)).for('update');

  if (!actor.billingRequestId && !request) {
    return undefined;
  }

  if (!request || request.id !== actor.billingRequestId || request.policy.version !== policy.version ||
    !actor.actorId || request.state !== 'authorized') {
    staleBilling();
  }

  await enforceChangePrice(tx, actor, request.original, request.terms);
  const lines = amendedLines(original, request);

  async function apply(orderId?: string) {
    if (!request) {
      staleBilling();
    }

    const state = transition(billingMachine, request.state, 'apply', { independent: false }).to;

    await tx.update(requests).set({ state, appliedBy: actor.actorId, orderId })
      .where(and(eq(requests.organizationId, organizationId), eq(requests.id, request.id)));
    await tx.insert(auditLogs).values({
      organizationId, actorId: actor.actorId, entityType: 'quotation_billing', entityId: quote.id, eventType: 'apply',
      diffJson: { requestId: request.id, orderId, state },
    });
  }

  return { lines, apply, request };
}

export async function linkQuotationTx(
  tx: TezAccountTx, source: Quote, selected: Line[], inserted: (typeof il.$inferSelect)[], direct?: Request
) {
  const organizationId = source.organizationId;
  const viaOrder = source.docType === 'SO';
  const quoteId = viaOrder ? source.sourceQuoteId : source.id;

  if (!quoteId) {
    return;
  }

  const [quote] = await tx.select().from(q).where(and(
    eq(q.organizationId, organizationId), eq(q.id, quoteId), eq(q.docType, 'SQ')
  )).for('update');

  if (!quote || quote.customerId !== source.customerId || (viaOrder && quote.status !== 'ordered')) {
    staleBilling();
  }

  const original = await tx.select().from(ol).where(and(eq(ol.organizationId, organizationId), eq(ol.orderId, quoteId)));
  const [request] = viaOrder ? await tx.select().from(requests).where(and(
    eq(requests.organizationId, organizationId), eq(requests.orderId, source.id),
    eq(requests.quoteId, quoteId), eq(requests.state, 'applied')
  )) : [direct];
  const limits = amendedLines(original, request);
  const prior = await tx.select({ line: billed.quoteLineId, qty: sql<string>`sum(${il.qtyBase})::text` }).from(billed)
    .innerJoin(il, and(eq(il.organizationId, organizationId), eq(il.id, billed.invoiceLineId)))
    .innerJoin(i, and(eq(i.organizationId, organizationId), eq(i.id, il.invoiceId)))
    .where(and(eq(billed.organizationId, organizationId), eq(billed.quoteId, quoteId), ne(i.status, 'voided')))
    .groupBy(billed.quoteLineId);

  const soldLines = new Map(inserted.map(line => [line.lineNo, line]));
  const rows = selected.map((line, index) => {
    const sold = soldLines.get(index + 1);
    const quoted = original.find(l => l.lineNo === line.lineNo);
    const limit = limits.find(l => l.lineNo === line.lineNo);

    if (!quoted || !sold || !limit || sold.productId !== quoted.productId || sold.businessUnitId !== quoted.businessUnitId ||
      sold.unitPriceMinor !== limit.unitPriceMinor || sold.taxBps !== quoted.taxBps || sold.discountBps !== quoted.discountBps ||
      toMinor(sold.qtyBase, 4) !== toMinor(line.qtyOrdered, 4)) {
      staleBilling();
    }

    const previous = prior.find(row => row.line === quoted.id);
    const cumulative = toMinor(previous?.qty ?? '0', 4) + toMinor(sold.qtyBase, 4);

    if (cumulative > toMinor(limit.qtyOrdered, 4) || (viaOrder && toMinor(line.qtyInvoiced, 4) + toMinor(sold.qtyBase, 4) > toMinor(limit.qtyOrdered, 4))) {
      staleBilling();
    }

    return {
      organizationId, quoteId, quoteLineId: quoted.id, orderLineId: viaOrder ? line.id : undefined, invoiceLineId: sold.id,
      requestId: request?.id, quotedQty: quoted.qtyOrdered, quotedUnitPriceMinor: quoted.unitPriceMinor,
    };
  });

  await tx.insert(billed).values(rows);
}
