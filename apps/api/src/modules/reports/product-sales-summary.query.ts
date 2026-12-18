import { and, eq, sql } from 'drizzle-orm';
import {
  categories, customers, productFamilies, products,
  salesInvoiceLines as l, salesInvoices as i, type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import { matchesSelection, reportProductFilterTx } from './report-selection.js';
import { reportTable } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';
import { salesWhere } from './sales-register.query.js';

export type SqlProductSummaryVariant =
  | 'sales_products'
  | 'sales_categories'
  | 'sales_families'
  | 'sales_customer_history';

const METRIC_COLUMNS: ReportExecutionResult['columns'] = [
  { key: 'soldQty', label: 'Sold Qty', type: 'number' },
  { key: 'returnedQty', label: 'Returned Qty', type: 'number' },
  { key: 'qty', label: 'Net Qty', type: 'number' },
  { key: 'discount', label: 'Discount', type: 'number' },
  { key: 'tax', label: 'Tax', type: 'number' },
  { key: 'total', label: 'Total', type: 'number' },
];

const LINE_METRICS = {
  soldQty: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SI' THEN ${l.qtyBase} ELSE 0 END), 0)::text`,
  returnedQty: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN ${l.qtyBase} ELSE 0 END), 0)::text`,
  qty: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${l.qtyBase} ELSE ${l.qtyBase} END), 0)::text`,
  discount: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${l.discountMinor} ELSE ${l.discountMinor} END), 0)::text`,
  tax: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${l.taxMinor} ELSE ${l.taxMinor} END), 0)::text`,
  total: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${l.lineTotalMinor} ELSE ${l.lineTotalMinor} END), 0)::text`,
};

type MetricRow = {
  soldQty: string;
  returnedQty: string;
  qty: string;
  discount: string;
  tax: string;
  total: string;
};

function mapMetrics(row: MetricRow, baseDigits: number) {
  return {
    soldQty: minorToNumber(toMinor(row.soldQty, 4), 4),
    returnedQty: minorToNumber(toMinor(row.returnedQty, 4), 4),
    qty: minorToNumber(toMinor(row.qty, 4), 4),
    discount: minorToNumber(BigInt(row.discount), baseDigits),
    tax: minorToNumber(BigInt(row.tax), baseDigits),
    total: minorToNumber(BigInt(row.total), baseDigits),
  };
}

function summarizeTotals(rows: MetricRow[], baseDigits: number) {
  let units = 0n;
  let total = 0n;

  for (const row of rows) {
    units += toMinor(row.qty, 4);
    total += BigInt(row.total);
  }

  return { count: rows.length, units: minorToNumber(units, 4), total: minorToNumber(total, baseDigits) };
}

export async function productSalesSummarySqlTx(
  tx: TezAccountTx,
  req: ReportRunRequest,
  variant: SqlProductSummaryVariant,
  baseDigits: number
): Promise<ReportExecutionResult> {
  const org = req.organizationId;
  const where = and(
    salesWhere(req),
    await reportProductFilterTx(tx, req),
    matchesSelection(l.businessUnitId, req.businessUnitId, req.businessUnitIds)
  );
  const custJoin = and(eq(customers.id, i.customerId), eq(customers.organizationId, org));
  const lineJoin = and(eq(l.invoiceId, i.id), eq(l.organizationId, org));
  const prodJoin = and(eq(products.id, l.productId), eq(products.organizationId, org));

  if (variant === 'sales_categories') {
    const grouped = await tx
      .select({ categoryId: categories.id, category: categories.name, ...LINE_METRICS })
      .from(i)
      .innerJoin(customers, custJoin)
      .innerJoin(l, lineJoin)
      .innerJoin(products, prodJoin)
      .leftJoin(categories, and(eq(categories.id, products.categoryId), eq(categories.organizationId, org)))
      .where(where)
      .groupBy(categories.id, categories.name);

    grouped.sort((a, b) => (a.category ?? '').localeCompare(b.category ?? ''));

    const rows = grouped.map((row) => ({
      category: row.category ?? 'Uncategorized',
      ...(!row.categoryId ? { categoryValueCode: 'uncategorized' } : {}),
      ...mapMetrics(row, baseDigits),
    }));

    return reportTable(req, [{ key: 'category', label: 'Category' }, ...METRIC_COLUMNS], rows, summarizeTotals(grouped, baseDigits));
  }

  if (variant === 'sales_families') {
    const grouped = await tx
      .select({ familyId: productFamilies.id, family: productFamilies.name, ...LINE_METRICS })
      .from(i)
      .innerJoin(customers, custJoin)
      .innerJoin(l, lineJoin)
      .innerJoin(products, prodJoin)
      .leftJoin(productFamilies, and(eq(productFamilies.id, products.familyId), eq(productFamilies.organizationId, org)))
      .where(where)
      .groupBy(productFamilies.id, productFamilies.name);

    grouped.sort((a, b) => (a.family ?? '').localeCompare(b.family ?? ''));

    const rows = grouped.map((row) => ({
      family: row.family ?? 'No Family',
      ...(!row.familyId ? { familyValueCode: 'unassigned_family' } : {}),
      ...mapMetrics(row, baseDigits),
    }));

    return reportTable(req, [{ key: 'family', label: 'Family' }, ...METRIC_COLUMNS], rows, summarizeTotals(grouped, baseDigits));
  }

  if (variant === 'sales_customer_history') {
    const grouped = await tx
      .select({
        customerId: customers.id, customer: customers.businessName,
        productId: products.id,
        code: sql<string>`(ARRAY_AGG(COALESCE(${l.soldProductCode}, ${products.code}) ORDER BY ${i.invoiceDate} DESC, ${i.createdAt} DESC, ${i.id} ASC, ${l.lineNo} ASC))[1]`,
        product: sql<string>`(ARRAY_AGG(COALESCE(${l.soldProductName}, ${products.name}) ORDER BY ${i.invoiceDate} DESC, ${i.createdAt} DESC, ${i.id} ASC, ${l.lineNo} ASC))[1]`,
        firstSale: sql<string | null>`MIN(${i.invoiceDate}) FILTER (WHERE ${i.docType} = 'SI')`,
        lastSale: sql<string | null>`MAX(${i.invoiceDate}) FILTER (WHERE ${i.docType} = 'SI')`,
        invoiceCount: sql<number>`COUNT(DISTINCT ${i.id}) FILTER (WHERE ${i.docType} = 'SI')::int`,
        ...LINE_METRICS,
      })
      .from(i)
      .innerJoin(customers, custJoin)
      .innerJoin(l, lineJoin)
      .innerJoin(products, prodJoin)
      .where(where)
      .groupBy(customers.id, customers.businessName, products.id);

    grouped.sort((a, b) => a.customer.localeCompare(b.customer) || a.code.localeCompare(b.code));

    const rows = grouped.map((row) => ({
      code: row.code, product: row.product, customer: row.customer,
      firstSale: row.firstSale, lastSale: row.lastSale, invoiceCount: row.invoiceCount,
      ...mapMetrics(row, baseDigits),
    }));

    return reportTable(
      req,
      [
        { key: 'customer', label: 'Customer' }, { key: 'code', label: 'Code' }, { key: 'product', label: 'Product' },
        { key: 'firstSale', label: 'First Sale' }, { key: 'lastSale', label: 'Last Sale' },
        { key: 'invoiceCount', label: 'Invoices', type: 'number' }, ...METRIC_COLUMNS,
      ],
      rows,
      summarizeTotals(grouped, baseDigits)
    );
  }

  const grouped = await tx
    .select({
      productId: products.id,
      code: sql<string>`(ARRAY_AGG(COALESCE(${l.soldProductCode}, ${products.code}) ORDER BY ${i.invoiceDate} DESC, ${i.createdAt} DESC, ${i.id} ASC, ${l.lineNo} ASC))[1]`,
      product: sql<string>`(ARRAY_AGG(COALESCE(${l.soldProductName}, ${products.name}) ORDER BY ${i.invoiceDate} DESC, ${i.createdAt} DESC, ${i.id} ASC, ${l.lineNo} ASC))[1]`,
      ...LINE_METRICS,
    })
    .from(i)
    .innerJoin(customers, custJoin)
    .innerJoin(l, lineJoin)
    .innerJoin(products, prodJoin)
    .where(where)
    .groupBy(products.id);

  grouped.sort((a, b) => a.code.localeCompare(b.code));

  const rows = grouped.map((row) => ({ code: row.code, product: row.product, ...mapMetrics(row, baseDigits) }));

  return reportTable(
    req,
    [{ key: 'code', label: 'Code' }, { key: 'product', label: 'Product' }, ...METRIC_COLUMNS],
    rows,
    summarizeTotals(grouped, baseDigits)
  );
}
