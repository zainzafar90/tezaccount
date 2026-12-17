import { and, eq, sql } from 'drizzle-orm';
import { customers, products, salesInvoiceLines as invoiceLine, salesInvoices as i, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { invoiceSellerId } from '../workforce/sales-credit-attribution.js';
import { matchesSelection, reportProductFilterTx } from './report-selection.js';
import { groupRows, reportTable, sumMinor } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';
import { salesByBatchTx, type SignedSale } from './sales-batches.query.js';
import { salesWhere } from './sales-register.query.js';

function history(group: SignedSale[]) {
  const sales = group.filter(line => line.docType === 'SI');
  const dates = sales.map(line => line.date).sort();

  return {
    customer: group[0]?.customer ?? '', firstSale: dates[0] ?? null, lastSale: dates.at(-1) ?? null,
    invoiceCount: new Set(sales.map(line => line.invoiceId)).size,
  };
}

export async function productSalesSummary(
  tx: TezAccountTx, req: ReportRunRequest, variant: string, lines: SignedSale[], baseDigits: number
): Promise<ReportExecutionResult> {
  const byCategory = variant === 'sales_categories';
  const byFamily = variant === 'sales_families';
  const byCustomer = variant === 'sales_customer_history';
  const byBatch = variant === 'sales_batches';
  const entries = byBatch ? await salesByBatchTx(tx, req.organizationId, lines) : lines;
  const groups = groupRows(entries, line => {
    if (byCategory) {
      return line.categoryId ?? '';
    }

    if (byFamily) {
      return line.familyId ?? '';
    }

    return [line.productId, byCustomer ? line.customerId : '', line.lotId].join('/');
  });

  const columns: ReportExecutionResult['columns'] = [];

  if (byCustomer) {
    columns.push({ key: 'customer', label: 'Customer' });
  }

  if (byCategory) {
    columns.push({ key: 'category', label: 'Category' });
  } else if (byFamily) {
    columns.push({ key: 'family', label: 'Family' });
  } else {
    columns.push({ key: 'code', label: 'Code' }, { key: 'product', label: 'Product' });
  }

  if (byBatch) {
    columns.push({ key: 'lot', label: 'Batch / Lot' });
  }

  if (byCustomer) {
    columns.push({ key: 'firstSale', label: 'First Sale' }, { key: 'lastSale', label: 'Last Sale' },
      { key: 'invoiceCount', label: 'Invoices', type: 'number' });
  }

  groups.sort(([a], [b]) => {
    if (byCategory) {
      return (a.category ?? '').localeCompare(b.category ?? '');
    }

    if (byFamily) {
      return (a.family ?? '').localeCompare(b.family ?? '');
    }

    const party = byCustomer ? a.customer.localeCompare(b.customer) : 0;

    return party || a.code.localeCompare(b.code) || (a.lot ?? '').localeCompare(b.lot ?? '');
  });

  const rows = groups.map(group => {
    const first = group[0];
    let identity: Record<string, string> = { code: first.code, product: first.product };

    if (byCategory) {
      identity = { category: first.category ?? 'Uncategorized', ...!first.categoryId ? { categoryValueCode: 'uncategorized' } : {} };
    } else if (byFamily) {
      identity = { family: first.family ?? 'No Family', ...!first.familyId ? { familyValueCode: 'unassigned_family' } : {} };
    }

    return {
      ...identity,
      ...byCustomer ? history(group) : {},
      ...byBatch ? { lot: first.lot ?? 'No confirmed batch', ...!first.lotId ? { lotValueCode: 'unassigned_lot' } : {} } : {},
      soldQty: sumMinor(group, line => line.docType === 'SI' ? line.qty : 0n, 4),
      returnedQty: sumMinor(group, line => line.docType === 'SC' ? -line.qty : 0n, 4),
      qty: sumMinor(group, line => line.qty, 4), discount: sumMinor(group, line => line.discount, baseDigits),
      tax: sumMinor(group, line => line.tax, baseDigits), total: sumMinor(group, line => line.total, baseDigits),
    };
  });

  return reportTable(req, [
    ...columns, { key: 'soldQty', label: 'Sold Qty', type: 'number' }, { key: 'returnedQty', label: 'Returned Qty', type: 'number' },
    { key: 'qty', label: 'Net Qty', type: 'number' }, { key: 'discount', label: 'Discount', type: 'number' },
    { key: 'tax', label: 'Tax', type: 'number' }, { key: 'total', label: 'Total', type: 'number' },
  ], rows, { count: rows.length, units: sumMinor(lines, line => line.qty, 4), total: sumMinor(lines, line => line.total, baseDigits) });
}

export async function salesPerformance(tx: TezAccountTx, req: ReportRunRequest, variant: string) {
  const org = req.organizationId;
  const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, org);
  const product = variant.startsWith('sales_product_');
  const master = product ? products : customers;
  const byField = variant.endsWith('_field');
  const recency = variant.endsWith('_recency');
  const cutoff = req.toDate ?? todayIsoDate();
  const period = recency ? { ...req, toDate: cutoff } : req;
  const key = byField ? sql<string>`coalesce(${master.customFields}[${req.groupField ?? 1}::int], '')` : master.id;
  const code = product ? products.code : customers.accountNumber;
  const name = product ? products.name : customers.businessName;
  const data = await tx.select({
    key,
    code: sql<string>`min(${code})`, name: sql<string>`min(${name})`,
    first: sql<string | null>`min(${i.invoiceDate}) filter (where ${i.docType} = 'SI')`,
    last: sql<string | null>`max(${i.invoiceDate}) filter (where ${i.docType} = 'SI')`,
    invoices: sql`count(distinct ${i.id}) filter (where ${i.docType} = 'SI')`.mapWith(Number),
    customers: sql`count(distinct ${customers.id})`.mapWith(Number),
    products: sql`count(distinct ${products.id})`.mapWith(Number),
    qty: sql<string>`sum(case when ${i.docType} = 'SC' then -${invoiceLine.qtyBase} else ${invoiceLine.qtyBase} end)::text`,
    gross: sql`sum(case when ${i.docType} = 'SI' then ${invoiceLine.lineTotalMinor} else 0 end)`.mapWith(BigInt),
    credits: sql`sum(case when ${i.docType} = 'SC' then ${invoiceLine.lineTotalMinor} else 0 end)`.mapWith(BigInt),
  }).from(i)
    .innerJoin(customers, and(eq(customers.organizationId, org), eq(customers.id, i.customerId)))
    .innerJoin(invoiceLine, and(eq(invoiceLine.organizationId, org), eq(invoiceLine.invoiceId, i.id)))
    .innerJoin(products, and(eq(products.organizationId, org), eq(products.id, invoiceLine.productId)))
    .where(and(
      salesWhere(period, 'transaction', master.customFields),
      await reportProductFilterTx(tx, req),
      matchesSelection(invoiceLine.businessUnitId, req.businessUnitId, req.businessUnitIds),
      matchesSelection(invoiceSellerId, req.salespersonId, req.salespersonIds)
    )).groupBy(sql`1`);
  const columns: ReportExecutionResult['columns'] = byField ? [{ key: 'field', label: 'Field Value' }] : [
    { key: 'code', label: product ? 'Code' : 'Account #' }, { key: 'name', label: product ? 'Product' : 'Customer' },
  ];
  const records = data.filter(row => (!recency || row.last !== null) && (!req.excludeZero || row.gross !== row.credits));

  records.sort((a, b) => {
    if (recency && a.last !== b.last) {
      return (a.last ?? '').localeCompare(b.last ?? '');
    }

    return byField ? a.key.localeCompare(b.key) : a.code.localeCompare(b.code);
  });

  return reportTable(req, [
    ...columns, { key: 'first', label: 'First Sale' }, { key: 'last', label: 'Last Sale' },
    ...recency ? [{ key: 'days', label: 'Days Since Sale', type: 'number' }] as const : [],
    { key: 'invoices', label: 'Invoices', type: 'number' }, { key: 'customers', label: 'Distinct Customers', type: 'number' },
    { key: 'products', label: 'Distinct Products', type: 'number' }, { key: 'qty', label: 'Qty', type: 'number' },
    { key: 'gross', label: 'Gross Sales', type: 'number' }, { key: 'credits', label: 'Credits', type: 'number' },
    { key: 'total', label: 'Net Sales', type: 'number' },
  ], records.map(row => ({
    ...byField ? { field: row.key || null } : { code: row.code, name: row.name },
    first: row.first, last: row.last,
    ...recency && row.last ? { days: (Date.parse(cutoff) - Date.parse(row.last)) / 86400000 } : {},
    invoices: row.invoices, customers: row.customers, products: row.products,
    qty: minorToNumber(toMinor(row.qty, 4), 4), gross: minorToNumber(row.gross, baseDigits),
    credits: minorToNumber(row.credits, baseDigits), total: minorToNumber(row.gross - row.credits, baseDigits),
  })), { count: records.length, total: sumMinor(records, row => row.gross - row.credits, baseDigits) });
}
