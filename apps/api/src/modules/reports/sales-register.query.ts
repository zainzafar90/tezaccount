import { matchesPartySelection, matchesSelection, reportProductFilterTx, selectedValues } from './report-selection.js';
import { masterFieldFilter } from './master-field-filter.js';
import { and, asc, desc, eq, gte, inArray, lte, notInArray, sql, type SQL } from 'drizzle-orm';
import { categories, productFamilies, products, customers, invoiceUnitSlices, salesInvoiceLines, salesInvoices, type TezAccountTx } from '@tezaccount/db';
import { listNumberRange } from '../../infra/list-range.helper.js';
import type { ReportRunRequest } from './report-types.js';

export function salesWhere(req: ReportRunRequest, origin = 'transaction', fields: typeof customers.customFields | typeof products.customFields = customers.customFields) {
  const { organizationId, fromDate, toDate, customerIds, docType, docTypes } = req;

  return and(
    eq(salesInvoices.organizationId, organizationId),
    masterFieldFilter(fields, req), eq(salesInvoices.origin, origin),
    notInArray(salesInvoices.status, ['voided', 'draft', 'pending_approval']),
    matchesPartySelection(salesInvoices.customerId, req, customerIds),
    matchesSelection(salesInvoices.docType, docType, docTypes),
    listNumberRange(salesInvoices.invoiceNumber, req.numberFrom, req.numberTo),
    fromDate ? gte(salesInvoices.invoiceDate, fromDate) : undefined,
    toDate ? lte(salesInvoices.invoiceDate, toDate) : undefined
  );
}

export async function querySalesRegisterTx(tx: TezAccountTx, req: ReportRunRequest, origin = 'transaction') {
  const { organizationId } = req;
  const unitIds = selectedValues(req.businessUnitId, req.businessUnitIds);
  const where = salesWhere(req, origin);
  const customerJoin = and(eq(customers.organizationId, organizationId), eq(customers.id, salesInvoices.customerId));
  const order = [desc(salesInvoices.invoiceDate), desc(salesInvoices.createdAt), desc(salesInvoices.id)];
  const document = {
    id: salesInvoices.id, reference: salesInvoices.reference,
    dueDate: salesInvoices.dueDate,
    customerId: salesInvoices.customerId,
    customer: customers.businessName, account: customers.accountNumber,
    docType: salesInvoices.docType,
    invoiceNumber: salesInvoices.invoiceNumber,
    invoiceDate: salesInvoices.invoiceDate,
    status: salesInvoices.status,
  };

  if (!unitIds) {
    return tx.select({
      ...document,
      subtotalMinor: salesInvoices.subtotalMinor,
      taxMinor: salesInvoices.taxMinor,
      totalMinor: salesInvoices.totalMinor,
      balanceDueMinor: salesInvoices.balanceDueMinor,
    }).from(salesInvoices).innerJoin(customers, customerJoin).where(where).orderBy(...order);
  }

  const lines = salesInvoiceLines;
  const unitList = sql.join(unitIds.map((id) => sql`${id}::uuid`), sql`, `);

  return tx.select({
    ...document,
    subtotalMinor: sql`SUM(${lines.lineTotalMinor} - ${lines.taxMinor} + ${lines.discountMinor})`.mapWith(BigInt),
    taxMinor: sql`SUM(${lines.taxMinor})`.mapWith(BigInt),
    totalMinor: sql`SUM(${lines.lineTotalMinor})`.mapWith(BigInt),
    balanceDueMinor: sql`(SELECT COALESCE(SUM(s.remaining_amount_minor), 0) FROM ${invoiceUnitSlices} s WHERE s.organization_id = ${organizationId} AND s.document_id = ${salesInvoices.id} AND s.document_type = ${salesInvoices.docType} AND s.business_unit_id IN (${unitList}))`.mapWith(BigInt),
  })
    .from(salesInvoices)
    .innerJoin(customers, customerJoin)
    .innerJoin(lines, and(
      eq(lines.organizationId, organizationId),
      eq(lines.invoiceId, salesInvoices.id),
      inArray(lines.businessUnitId, unitIds)
    ))
    .where(where)
    .groupBy(salesInvoices.id, customers.id)
    .orderBy(...order);
}

export async function querySalesLinesTx(tx: TezAccountTx, req: ReportRunRequest, extra?: SQL) {
  const l = salesInvoiceLines;
  const i = salesInvoices;

  return tx.select({
    lineId: l.id, branchId: i.branchId, reference: i.reference,
    categoryId: categories.id, category: categories.name,
    familyId: productFamilies.id, family: productFamilies.name,
    invoiceId: i.id, date: i.invoiceDate, number: i.invoiceNumber, docType: i.docType,
    customerId: i.customerId, customer: customers.businessName, account: customers.accountNumber, line: l.lineNo,
    productId: l.productId, code: sql<string>`COALESCE(${l.soldProductCode}, ${products.code})`,
    product: sql<string>`COALESCE(${l.soldProductName}, ${products.name})`,
    qtyUom: l.qtyUom, unitPrice: l.unitPriceMinor, qty: l.qtyBase, discount: l.discountMinor, tax: l.taxMinor, total: l.lineTotalMinor,
  }).from(i)
    .innerJoin(customers, and(eq(customers.id, i.customerId), eq(customers.organizationId, req.organizationId)))
    .innerJoin(l, and(eq(l.invoiceId, i.id), eq(l.organizationId, req.organizationId)))
    .innerJoin(products, and(eq(products.id, l.productId), eq(products.organizationId, req.organizationId)))
    .leftJoin(categories, and(eq(categories.id, products.categoryId), eq(categories.organizationId, req.organizationId)))
    .leftJoin(productFamilies, and(eq(productFamilies.id, products.familyId), eq(productFamilies.organizationId, req.organizationId)))
    .where(and(salesWhere(req), extra, await reportProductFilterTx(tx, req),
      matchesSelection(l.businessUnitId, req.businessUnitId, req.businessUnitIds)))
    .orderBy(desc(i.invoiceDate), desc(i.createdAt), i.id, l.lineNo);
}

export async function querySalesByCustomerSqlTx(tx: TezAccountTx, req: ReportRunRequest, origin = 'transaction') {
  const i = salesInvoices;

  return tx
    .select({
      customerId: i.customerId,
      customer: customers.businessName,
      invoiceCount: sql<number>`COUNT(*) FILTER (WHERE ${i.docType} = 'SI')::int`,
      subtotal: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${i.subtotalMinor} ELSE ${i.subtotalMinor} END), 0)::text`,
      tax: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${i.taxMinor} ELSE ${i.taxMinor} END), 0)::text`,
      total: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${i.totalMinor} ELSE ${i.totalMinor} END), 0)::text`,
      balance: sql<string>`COALESCE(SUM(CASE WHEN ${i.docType} = 'SC' THEN -${i.balanceDueMinor} ELSE ${i.balanceDueMinor} END), 0)::text`,
    })
    .from(i)
    .innerJoin(customers, and(eq(customers.organizationId, req.organizationId), eq(customers.id, i.customerId)))
    .where(salesWhere(req, origin))
    .groupBy(i.customerId, customers.businessName)
    .orderBy(desc(sql`MAX(${i.invoiceDate})`), desc(sql`MAX(${i.createdAt})`), asc(customers.businessName));
}
