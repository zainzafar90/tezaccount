import { matchesSelection, reportProductFilterTx } from './report-selection.js';
import { masterFieldFilter } from './master-field-filter.js';
import { and, desc, eq, inArray, ne, notInArray } from 'drizzle-orm';
import { supplierBills as b, suppliers, type TezAccountTx } from '@tezaccount/db';
import { CURRENCY_BY_CODE, minorToNumber } from '@tezaccount/shared';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { listNumberRange } from '../../infra/list-range.helper.js';
import { documentLinksReport, documentSummary, outstandingDocuments } from './document-links-report.js';
import { reportItemsTx } from './report-items.query.js';
import { groupRows, reportPeriod, reportResult, reportTable, sumMinor } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';

interface Bill {
  id: string;
  number: string;
  date: string;
  docType: string;
  party: string;
  totalMinor: bigint;
  taxMinor: bigint;
}

async function billItemsReport(tx: TezAccountTx, req: ReportRunRequest, variant: string, bills: Bill[], baseDigits: number) {
  const products = variant.startsWith('bills_products_');
  const items = await reportItemsTx(tx, req.organizationId, false, bills.map(b => b.id), await reportProductFilterTx(tx, req));
  const lines = bills.flatMap(bill => {
    const sign = bill.docType === 'VC' ? -1n : 1n;
    const details = items.get(bill.id) ?? [null];

    return details.map((item, i) => ({
      bill, item, amount: item ? item.amount * sign : null,
      qty: item?.qty != null ? item.qty * sign : null,
      total: i === 0 ? bill.totalMinor * sign : null,
      tax: i === 0 ? bill.taxMinor * sign : null,
    }));
  }).filter(l => !products || l.item?.productId);
  const itemCols = [
    { key: 'code', label: 'Code' }, { key: 'product', label: products ? 'Product' : 'Description' },
    { key: 'qty', label: 'Qty', type: 'number' }, { key: 'amount', label: 'Line Amount', type: 'number' },
  ] as const;
  const total = sumMinor(lines, l => (products ? l.amount : l.total) ?? 0n, baseDigits);
  const totals = { count: new Set(lines.map(l => l.bill.id)).size, total };

  if (variant === 'bills_products_summary') {
    const rows = groupRows(lines, l => l.item?.productId ?? '').map(g => ({
      code: g[0].item?.code ?? '', product: g[0].item?.product ?? '',
      qty: g.some(l => l.qty === null) ? null : sumMinor(g, l => l.qty ?? 0n, 4),
      amount: sumMinor(g, l => l.amount ?? 0n, baseDigits),
      count: new Set(g.map(l => l.bill.id)).size,
    }));

    return reportTable(req, [...itemCols, { key: 'count', label: 'Documents', type: 'number' }], rows, totals);
  }

  if (variant === 'bills_products_detail') {
    lines.sort((a, b) => (a.item?.code ?? '').localeCompare(b.item?.code ?? ''));
  }

  const rows = lines.map(({ bill, item, amount, qty, total, tax }) => ({
    date: bill.date, number: bill.number, docType: bill.docType, supplier: bill.party,
    code: item?.code ?? '', product: item?.product ?? '', qty: qty === null ? null : minorToNumber(qty, 4),
    amount: amount === null ? null : minorToNumber(amount, baseDigits),
    ...products ? {} : { tax: tax === null ? null : minorToNumber(tax, baseDigits), total: total === null ? null : minorToNumber(total, baseDigits) },
  }));

  return reportTable(req, [
    { key: 'date', label: 'Date' }, { key: 'docType', label: 'Type' }, { key: 'number', label: 'Bill #' },
    { key: 'supplier', label: 'Supplier' }, ...itemCols,
    ...products ? [] : [{ key: 'tax', label: 'Tax', type: 'number' as const }, { key: 'total', label: 'Total', type: 'number' as const }],
  ], rows, totals);
}

export async function runPurchaseReport(tx: TezAccountTx, req: ReportRunRequest, variant: string): Promise<ReportExecutionResult> {
  const fxOnly = variant === 'fx_bills_detail';
  const byDate = variant === 'bills_by_date';
  const { baseCurrency, baseDigits } = await resolveOrgBaseCurrencyTx(tx, req.organizationId);
  const money = (minor: bigint) => minorToNumber(minor, baseDigits);
  const bySupplier = variant.endsWith('_supplier') || variant === 'bills_summary';
  const order = [desc(b.billDate), desc(b.createdAt), b.id];
  const filtered = await tx.select({
    id: b.id, reference: b.reference, party: suppliers.businessName, account: suppliers.accountNumber, partyId: suppliers.id, number: b.billNumber, date: b.billDate,
    dueDate: b.dueDate, docType: b.docType, status: b.status,
    currencyCode: b.currencyCode, exchangeRate: b.exchangeRate, totalTxnMinor: b.totalTxnMinor, shipmentRef: b.shipmentRef,
    subtotalMinor: b.subtotalMinor, taxMinor: b.taxMinor, totalMinor: b.totalMinor, balanceDueMinor: b.balanceDueMinor,
  }).from(b).innerJoin(suppliers, and(eq(suppliers.organizationId, req.organizationId), eq(suppliers.id, b.supplierId)))
    .where(and(
      eq(b.organizationId, req.organizationId), eq(b.origin, variant === 'bills_opening' ? 'opening_balance' : 'transaction'), notInArray(b.status, ['voided', 'draft', 'pending_approval']),
      req.partyId ? eq(b.supplierId, req.partyId) : undefined, req.supplierIds ? inArray(b.supplierId, req.supplierIds) : undefined,
      masterFieldFilter(suppliers.customFields, req), matchesSelection(b.docType, req.docType, req.docTypes),
      fxOnly ? ne(b.currencyCode, baseCurrency) : undefined,
      reportPeriod(b.billDate, req), listNumberRange(b.billNumber, req.numberFrom, req.numberTo)
    )).orderBy(...(bySupplier ? [suppliers.businessName, suppliers.id, ...order] : order));

  if (variant.startsWith('bills_detail') || variant.startsWith('bills_products_')) {
    return billItemsReport(tx, req, variant, filtered, baseDigits);
  }

  if (variant.startsWith('bills_payment_') || variant === 'bills_opening') {
    return documentLinksReport(tx, req, variant, filtered, baseDigits);
  }

  if (variant === 'bills_daily' || variant === 'bills_summary') {
    return documentSummary(req, filtered, bySupplier, baseDigits);
  }

  if (variant === 'bills_unpaid' || variant === 'bills_partial') {
    return outstandingDocuments(req, filtered, variant === 'bills_partial', baseDigits);
  }

  const rows = filtered.map((b) => {
    const sign = b.docType === 'VC' ? -1n : 1n;

    return {
      date: b.date, docType: b.docType, number: b.number,
      ...byDate ? { dueDate: b.dueDate, subtotal: money(b.subtotalMinor * sign), tax: money(b.taxMinor * sign) } : {},
      supplier: b.party, currency: b.currencyCode,
      rate: Number(b.exchangeRate), foreignTotal: minorToNumber((b.totalTxnMinor || b.totalMinor) * sign, CURRENCY_BY_CODE.get(b.currencyCode.toUpperCase())?.minorDigits ?? 2),
      total: money(b.totalMinor * sign), balance: money(b.balanceDueMinor * sign),
      shipmentRef: b.shipmentRef ?? '-', status: b.status,
    };
  });

  return reportResult(req, {
    title: fxOnly ? 'FX Bills & Credits Detail' : 'Purchase Bills & Credit Notes Register',
    presetName: req.presetName ?? 'Purchase Bills/Credits (By Supplier)',
  }, [
    { key: 'date', label: 'Date', type: 'string' }, { key: 'docType', label: 'Type', type: 'string' },
    { key: 'number', label: 'Bill #', type: 'string' }, { key: 'supplier', label: 'Supplier', type: 'string' },
    ...byDate ? [{ key: 'dueDate', label: 'Due Date' }, { key: 'subtotal', label: 'Subtotal', type: 'number' as const },
      { key: 'tax', label: 'Tax', type: 'number' as const }] : [],
    { key: 'currency', label: 'Currency', type: 'string' }, { key: 'rate', label: 'FX Rate', type: 'number' },
    { key: 'foreignTotal', label: 'Foreign Total', type: 'number' }, { key: 'total', label: 'Base Total', type: 'number' },
    { key: 'balance', label: 'Open Base', type: 'number' }, { key: 'shipmentRef', label: 'Shipment', type: 'string' },
    { key: 'status', label: 'Status', type: 'string' },
  ], rows, { count: rows.length, total: sumMinor(filtered, b => b.docType === 'VC' ? -b.totalMinor : b.totalMinor, baseDigits) });
}
