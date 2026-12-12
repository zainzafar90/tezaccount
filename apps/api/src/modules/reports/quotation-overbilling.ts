import { postedSaleStatuses } from '../workforce/sales-credit-attribution.js';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  customers, products, quotationBillingRequests as requests, quotationBillings as links, salesInvoiceLines as lines,
  salesInvoices as invoices, salesOrderLines, salesOrders as quotes, type TezAccountTx, users,
} from '@tezaccount/db';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import { listNumberRange } from '../../infra/list-range.helper.js';
import { masterFieldFilter } from './master-field-filter.js';
import { reportProductFilterTx } from './report-product-filter.js';
import { matchesSelection } from './report-selection.js';
import { groupRows, reportPeriod, reportTable } from './report-table.js';
import type { ReportRunRequest } from './report-types.js';

const orders = alias(quotes, 'linked_orders');
const reviewer = alias(users, 'reviewer');
const gross = (qty: bigint, price: bigint) => (qty * price + 5000n) / 10000n;

export async function quotationOverbilling(tx: TezAccountTx, req: ReportRunRequest) {
  const org = req.organizationId;
  const rows = await tx.select({
    quoteId: quotes.id, quoteLineId: links.quoteLineId, docNumber: quotes.docNumber, date: quotes.docDate, status: quotes.status,
    party: customers.businessName, line: salesOrderLines.lineNo, quoted: links.quotedQty,
    code: sql<string>`coalesce(${lines.soldProductCode}, ${products.code})`,
    product: sql<string>`coalesce(${lines.soldProductName}, ${products.name})`,
    credited: lines.creditedQtyBase, quotedPrice: links.quotedUnitPriceMinor, invoiced: lines.qtyBase, price: lines.unitPriceMinor, invoiceId: invoices.id,
    invoice: invoices.invoiceNumber, invoiceDate: invoices.invoiceDate, orderId: orders.id, orderNumber: orders.docNumber,
    reason: requests.reason, requester: users.name, reviewer: reviewer.name, outcome: requests.outcome,
  }).from(links)
    .innerJoin(quotes, and(eq(quotes.id, links.quoteId), eq(quotes.organizationId, org), eq(quotes.docType, 'SQ')))
    .innerJoin(customers, and(eq(customers.organizationId, org), eq(customers.id, quotes.customerId)))
    .innerJoin(lines, and(eq(lines.organizationId, org), eq(lines.id, links.invoiceLineId)))
    .innerJoin(products, and(eq(products.id, lines.productId), eq(products.organizationId, org)))
    .innerJoin(invoices, and(eq(invoices.organizationId, org), eq(invoices.id, lines.invoiceId), eq(invoices.docType, 'SI')))
    .leftJoin(salesOrderLines, and(eq(salesOrderLines.organizationId, org), eq(salesOrderLines.id, links.quoteLineId)))
    .leftJoin(orders, and(eq(orders.organizationId, org), eq(orders.id, invoices.sourceOrderId), eq(orders.docType, 'SO')))
    .leftJoin(requests, and(eq(requests.id, links.requestId), eq(requests.organizationId, org)))
    .leftJoin(users, eq(users.id, requests.requester))
    .leftJoin(reviewer, eq(reviewer.id, requests.reviewer))
    .where(and(
      eq(links.organizationId, org), inArray(invoices.status, postedSaleStatuses),
      reportPeriod(quotes.docDate, req), listNumberRange(quotes.docNumber, req.numberFrom, req.numberTo),
      req.status ? eq(quotes.status, req.status) : undefined,
      matchesSelection(quotes.customerId, req.partyId, req.customerIds),
      masterFieldFilter(customers.customFields, req), await reportProductFilterTx(tx, req),
      req.businessUnitId ? eq(lines.businessUnitId, req.businessUnitId) : undefined
    )).orderBy(desc(quotes.docDate), quotes.id, salesOrderLines.lineNo, asc(invoices.invoiceDate), invoices.createdAt, invoices.id);
  const output = groupRows(rows, row => row.quoteLineId).flatMap(group => {
    const quoted = toMinor(group[0].quoted, 4);
    const qty = group.reduce((sum, row) => sum + toMinor(row.invoiced, 4), 0n);

    if (qty <= quoted && group.every(row => row.price <= row.quotedPrice)) {
      return [];
    }

    let cumulative = 0n;
    let billedGross = 0n;
    let credits = 0n;

    return group.map(row => {
      const { quotedPrice, price, invoiced, ...info } = row;
      const units = toMinor(invoiced, 4);

      cumulative += units;
      credits += toMinor(row.credited, 4);
      billedGross += gross(units, price);

      return {
        ...info, quoted: minorToNumber(quoted, 4), quotedPrice: minorToNumber(quotedPrice),
        price: minorToNumber(price), invoiced: minorToNumber(units, 4), billed: minorToNumber(cumulative, 4),
        credited: minorToNumber(credits, 4), retained: minorToNumber(cumulative - credits, 4),
        excess: minorToNumber(cumulative > quoted ? cumulative - quoted : 0n, 4),
        extraRate: minorToNumber(price - quotedPrice),
        extraGross: minorToNumber(billedGross - gross(cumulative < quoted ? cumulative : quoted, quotedPrice)),
      };
    });
  });

  return reportTable(req, [
    { key: 'docNumber', label: 'Quotation #' }, { key: 'date', label: 'Quotation Date' }, { key: 'status', label: 'Status' },
    { key: 'party', label: 'Customer' }, { key: 'line', label: 'Line', type: 'number' }, { key: 'code', label: 'Code' }, { key: 'product', label: 'Product' },
    { key: 'quoted', label: 'Quoted Qty', type: 'number' }, { key: 'quotedPrice', label: 'Quoted Price', type: 'number' },
    { key: 'orderNumber', label: 'Order #' }, { key: 'invoice', label: 'Invoice #' }, { key: 'invoiceDate', label: 'Invoice Date' },
    { key: 'invoiced', label: 'Invoice Qty', type: 'number' }, { key: 'price', label: 'Unit Price', type: 'number' },
    { key: 'billed', label: 'Cumulative Qty', type: 'number' }, { key: 'excess', label: 'Excess Qty', type: 'number' },
    { key: 'extraRate', label: 'Unit Price Increase', type: 'number' }, { key: 'extraGross', label: 'Cumulative Gross Excess', type: 'number' },
    { key: 'credited', label: 'Cumulative Credited Qty', type: 'number' }, { key: 'retained', label: 'Net Qty', type: 'number' },
    { key: 'outcome', label: 'Billing Rule' }, { key: 'reason', label: 'Reason' }, { key: 'requester', label: 'Requested By' },
    { key: 'reviewer', label: 'Reviewed By' },
  ], output, { orders: new Set(output.map(row => row.quoteId)).size });
}
