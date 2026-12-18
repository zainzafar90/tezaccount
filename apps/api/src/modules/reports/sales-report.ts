import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { salesBatchSummary, salesPerformance } from './product-sales-summary.js';
import { productSalesSummarySqlTx, type SqlProductSummaryVariant } from './product-sales-summary.query.js';
import { selectedValues } from './report-selection.js';
import { groupDetailRows, groupRows, reportResult, reportTable, sumMinor } from './report-table.js';
import { type TezAccountTx } from '@tezaccount/db';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';
import { querySalesByCustomerSqlTx, querySalesLinesTx, querySalesRegisterTx } from './sales-register.query.js';
import { documentSummary, outstandingDocuments } from './document-links-report.js';

const SQL_PRODUCT_SUMMARY_VARIANTS = new Set<SqlProductSummaryVariant>([
  'sales_products',
  'sales_categories',
  'sales_families',
  'sales_customer_history',
]);

function isSqlProductSummaryVariant(variant: string): variant is SqlProductSummaryVariant {
  return SQL_PRODUCT_SUMMARY_VARIANTS.has(variant as SqlProductSummaryVariant);
}

function direction(doc: { docType: string }) {
  return doc.docType === 'SC' ? -1n : 1n;
}

export async function runSalesReport(tx: TezAccountTx, req: ReportRunRequest, variant: string): Promise<ReportExecutionResult> {
  if (variant.endsWith('_performance') || variant.endsWith('_field') || variant.endsWith('_recency')) {
    return salesPerformance(tx, req, variant);
  }

  const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, req.organizationId);
  const money = (minor: bigint) => minorToNumber(minor, baseDigits);

  if (variant === 'sales_daily' || variant === 'sales_unpaid' || variant === 'sales_partial') {
    const docs = (await querySalesRegisterTx(tx, req)).map(i => ({
      ...i, party: i.customer, partyId: i.customerId, number: i.invoiceNumber, date: i.invoiceDate,
    }));

    return variant === 'sales_daily'
      ? documentSummary(req, docs, false, baseDigits)
      : outstandingDocuments(req, docs, variant === 'sales_partial', baseDigits);
  }

  if (variant === 'sales_by_customer' && !selectedValues(req.businessUnitId, req.businessUnitIds)) {
    const grouped = await querySalesByCustomerSqlTx(tx, req);
    let totalMinor = 0n;
    const rows = grouped.map((row) => {
      const rowTotal = BigInt(row.total);

      totalMinor += rowTotal;

      return {
        customer: row.customer,
        invoiceCount: row.invoiceCount,
        subtotal: money(BigInt(row.subtotal)),
        tax: money(BigInt(row.tax)),
        total: money(rowTotal),
        balance: money(BigInt(row.balance)),
      };
    });

    return reportTable(req, [
      { key: 'customer', label: 'Customer' }, { key: 'invoiceCount', label: 'Invoices', type: 'number' },
      { key: 'subtotal', label: 'Subtotal', type: 'number' }, { key: 'tax', label: 'Tax', type: 'number' },
      { key: 'total', label: 'Net Sales', type: 'number' }, { key: 'balance', label: 'Open Balance', type: 'number' },
    ], rows, { customers: rows.length, total: money(totalMinor) });
  }

  if (isSqlProductSummaryVariant(variant)) {
    return productSalesSummarySqlTx(tx, req, variant, baseDigits);
  }

  if (variant === 'sales_by_date' || variant === 'sales_by_customer') {
    const filtered = await querySalesRegisterTx(tx, req);
    const total = sumMinor(filtered, i => i.totalMinor * direction(i), baseDigits);

    if (variant === 'sales_by_customer') {
      const rows = groupRows(filtered, i => i.customerId).map(group => ({
        customer: group[0].customer, invoiceCount: group.filter(i => i.docType === 'SI').length,
        subtotal: sumMinor(group, i => i.subtotalMinor * direction(i), baseDigits), tax: sumMinor(group, i => i.taxMinor * direction(i), baseDigits),
        total: sumMinor(group, i => i.totalMinor * direction(i), baseDigits), balance: sumMinor(group, i => i.balanceDueMinor * direction(i), baseDigits),
      }));

      return reportTable(req, [
        { key: 'customer', label: 'Customer' }, { key: 'invoiceCount', label: 'Invoices', type: 'number' },
        { key: 'subtotal', label: 'Subtotal', type: 'number' }, { key: 'tax', label: 'Tax', type: 'number' },
        { key: 'total', label: 'Net Sales', type: 'number' }, { key: 'balance', label: 'Open Balance', type: 'number' },
      ], rows, { customers: rows.length, total });
    }

    const rows = filtered.map((i) => ({
      date: i.invoiceDate, docType: i.docType, number: i.invoiceNumber, customer: i.customer,
      subtotal: money(i.subtotalMinor * direction(i)), tax: money(i.taxMinor * direction(i)),
      total: money(i.totalMinor * direction(i)), balance: money(i.balanceDueMinor * direction(i)), status: i.status,
    }));

    return groupDetailRows(req, reportResult(req, {
      title: 'Sales & Credit Notes Register', presetName: req.presetName ?? 'Sale Invoices/Credits (By Date)',
    }, [
      { key: 'date', label: 'Date', type: 'string' }, { key: 'docType', label: 'Type', type: 'string' },
      { key: 'number', label: 'Invoice #', type: 'string' }, { key: 'customer', label: 'Customer', type: 'string' },
      { key: 'subtotal', label: 'Subtotal', type: 'number' }, { key: 'tax', label: 'Tax', type: 'number' },
      { key: 'total', label: 'Total', type: 'number' }, { key: 'balance', label: 'Open Balance', type: 'number' },
      { key: 'status', label: 'Status', type: 'string' },
    ], rows, { count: rows.length, total }), filtered, i => ({ key: i.customerId, label: i.account, amount: i.totalMinor * direction(i), scale: baseDigits }));
  }

  const lines = (await querySalesLinesTx(tx, req)).map(l => ({
    ...l, qty: toMinor(l.qty, 4) * direction(l), tax: l.tax * direction(l), discount: l.discount * direction(l), total: l.total * direction(l),
  }));

  if (variant === 'sales_batches') {
    return salesBatchSummary(tx, req, lines, baseDigits);
  }

  const totals = { count: lines.length, total: sumMinor(lines, l => l.total, baseDigits) };
  const amounts = [
    { key: 'qty', label: 'Qty', type: 'number' }, { key: 'discount', label: 'Discount', type: 'number' },
    { key: 'tax', label: 'Tax', type: 'number' }, { key: 'total', label: 'Total', type: 'number' },
  ] as const;

  const byParty = variant === 'sales_party_lines';
  const byInvoice = variant === 'sales_invoice_lines';

  if (byParty || variant === 'sales_customer_products') {
    const rows = groupRows(lines, l => l.customerId + l.productId + (byParty ? l.invoiceId : '')).map(group => ({
      customer: group[0].customer, code: group[0].code, product: group[0].product,
      ...byParty ? { date: group[0].date, number: group[0].number, lines: group.length } : {},
      qty: sumMinor(group, l => l.qty, 4), discount: sumMinor(group, l => l.discount, baseDigits),
      tax: sumMinor(group, l => l.tax, baseDigits), total: sumMinor(group, l => l.total, baseDigits),
    }));

    rows.sort((a, b) => a.customer.localeCompare(b.customer) || a.code.localeCompare(b.code));

    return reportTable(req, [
      { key: 'customer', label: 'Customer' }, { key: 'code', label: 'Code' }, { key: 'product', label: 'Product' },
      ...byParty ? [{ key: 'date', label: 'Date' }, { key: 'number', label: 'Invoice #' },
        { key: 'lines', label: 'Lines', type: 'number' as const }] : [], ...amounts,
    ], rows, totals);
  }

  if (byInvoice) {
    lines.sort((a, b) => a.number.localeCompare(b.number) || a.invoiceId.localeCompare(b.invoiceId) || a.line - b.line);
  }

  const rows = lines.map(l => ({
    date: l.date, number: l.number, line: l.line, customer: l.customer, code: l.code, product: l.product,
    ...byInvoice ? { qtyUom: minorToNumber(toMinor(l.qtyUom, 4) * direction(l), 4), unitPrice: money(l.unitPrice) } : {},
    qty: minorToNumber(l.qty, 4), discount: money(l.discount), tax: money(l.tax), total: money(l.total),
  }));

  return groupDetailRows(req, reportTable(req, [
    { key: 'date', label: 'Date' }, { key: 'number', label: 'Invoice #' }, { key: 'line', label: 'Line', type: 'number' },
    { key: 'customer', label: 'Customer' }, { key: 'code', label: 'Code' }, { key: 'product', label: 'Product' },
    ...byInvoice ? [{ key: 'qtyUom', label: 'Qty (UOM)', type: 'number' as const },
      { key: 'unitPrice', label: 'Unit Price', type: 'number' as const }] : [], ...amounts,
  ], rows, totals), lines, l => req.groupBy === 'product'
    ? { key: l.productId, label: l.code, amount: l.total, scale: baseDigits }
    : { key: l.customerId, label: l.account, amount: l.total, scale: baseDigits });
}
