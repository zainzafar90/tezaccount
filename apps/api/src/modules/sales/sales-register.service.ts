import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  accounts, businessUnits, customers, employees, invoiceUnitSlices,
  products, salesInvoiceLines, salesInvoices, stockLots,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { diffDaysIso } from '@tezaccount/accounting-core';
import { minorToNumber } from '@tezaccount/shared';
import { hasActorPermission, resolveTenantDefaultsTx, todayIsoDate } from '../../infra/tenant-context.js';
import { getCustomerPriceListMapTx, listActivePriceListsSummaryTx } from '../inventory/price-lists-helpers.js';
import { queryPartyBalancesAsOfTx } from '../ledger/party-ledger.query.js';
import { loadSalesCreditSummariesTx } from './sales-register-credit-summary.helper.js';
import {
  openInvoice, resolveSearchCustomerIdsTx, salesDocumentOrder,
  buildSalesInvoicesWhere,
  type SalesInvoiceFilterOpts,
} from './sales-register-filter.helper.js';

const MAX_UNPAGINATED_REGISTER_LIMIT = 500;
const MAX_SINGLE_CUSTOMER_OPEN_LIMIT = 2000;

const registerInvoice = {
  id: salesInvoices.id, docType: salesInvoices.docType, origin: salesInvoices.origin, invoiceNumber: salesInvoices.invoiceNumber,
  customerId: salesInvoices.customerId, invoiceDate: salesInvoices.invoiceDate, dueDate: salesInvoices.dueDate,
  reference: salesInvoices.reference, notes: salesInvoices.notes, subtotalMinor: salesInvoices.subtotalMinor,
  discountMinor: salesInvoices.discountMinor, taxMinor: salesInvoices.taxMinor, totalMinor: salesInvoices.totalMinor,
  paidMinor: salesInvoices.paidMinor, creditedMinor: salesInvoices.creditedMinor, balanceDueMinor: salesInvoices.balanceDueMinor,
  status: salesInvoices.status, journalEntryId: salesInvoices.journalEntryId,
};
const registerCustomer = {
  id: customers.id, accountNumber: customers.accountNumber, businessName: customers.businessName, phone: customers.phone,
  termDays: customers.termDays, creditLimitMinor: customers.creditLimitMinor, defaultDiscountBps: customers.defaultDiscountBps,
};

export interface SalesRegisterQueryOptions extends SalesInvoiceFilterOpts {
  limit?: number;
  offset?: number;
  slim?: boolean;
}

function calcDaysPastDue(todayIso: string, dueDate: string | null, docType: string, status: string, balanceDueMinor: bigint): number | null {
  if (docType !== 'SI' || status === 'voided' || balanceDueMinor <= 0n || !dueDate) {
    return null;
  }

  const diff = diffDaysIso(dueDate, todayIso);

  return diff >= 0 ? diff : null;
}

export async function listSalesInvoicesRegister(
  db: TezAccountDb,
  organizationId: string,
  opts?: SalesRegisterQueryOptions,
  actor?: { isOrgAdmin?: boolean; permissions?: Record<string, string[]> }
) {
  const canSi = hasActorPermission(actor, 'sales_invoices', 'view');
  const canSc = hasActorPermission(actor, 'sales_credits', 'view');
  const allowedDocTypes: Array<'SI' | 'SC'> = [...(canSi ? ['SI' as const] : []), ...(canSc ? ['SC' as const] : [])];
  const defaultLimit = Boolean(opts?.customerId) && opts?.statusFilter === 'open'
    ? MAX_SINGLE_CUSTOMER_OPEN_LIMIT
    : MAX_UNPAGINATED_REGISTER_LIMIT;
  const limit = opts?.limit !== undefined ? Math.min(Math.max(opts.limit, 1), 500) : defaultLimit;
  const offset = Math.max(opts?.offset ?? 0, 0);
  const slim = !canSi || Boolean(opts?.slim);
  const todayIso = todayIsoDate();

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [defaults, matchedCustomerIds] = await Promise.all([
        slim ? Promise.resolve(undefined) : resolveTenantDefaultsTx(tx, organizationId),
        resolveSearchCustomerIdsTx(tx, organizationId, opts?.q),
      ]);
      const invWhere = buildSalesInvoicesWhere(organizationId, allowedDocTypes, todayIso, { ...opts, matchedCustomerIds });
      const invOrder = salesDocumentOrder('invoices', opts?.sortBy, opts?.sortDir);
      const selection = tx.select(registerInvoice).from(salesInvoices);
      const ordered = opts?.sortBy === 'customer' || opts?.sortBy === 'accountNumber'
        ? selection.innerJoin(customers, and(eq(customers.organizationId, organizationId), eq(customers.id, salesInvoices.customerId)))
        : selection;
      const baseInvQ = ordered.where(invWhere).orderBy(...invOrder);

      const [[totalRow], invRows, unitRows, empRows, acctRows] = await Promise.all([
        tx.select({
          cnt: sql<number>`COUNT(*)::int`,
          open: sql<string>`COALESCE(SUM(${salesInvoices.balanceDueMinor}) FILTER (WHERE ${openInvoice}), 0)::text`,
        }).from(salesInvoices).where(invWhere),
        baseInvQ.limit(limit).offset(offset),
        tx.select({ id: businessUnits.id, code: businessUnits.code, name: businessUnits.name, status: businessUnits.status }).from(businessUnits).where(eq(businessUnits.organizationId, organizationId)).orderBy(asc(businessUnits.priorityRank)),
        !canSi ? Promise.resolve([]) : tx.select({ id: employees.id, name: employees.name, commissionRateBps: employees.commissionRateBps }).from(employees)
          .where(and(eq(employees.organizationId, organizationId), eq(employees.commissionEligible, true), eq(employees.status, 'active')))
          .orderBy(asc(employees.name)),
        !canSi ? Promise.resolve([]) : tx.select({ code: accounts.code, name: accounts.name }).from(accounts)
          .where(and(eq(accounts.organizationId, organizationId), eq(accounts.isBankOrCash, true),
            eq(accounts.status, 'active'), eq(accounts.allowPaymentReceipt, true)))
          .orderBy(asc(accounts.code)),
      ]);

      const invIds = invRows.map((i) => i.id);
      const pageScIds = invRows.filter((i) => i.docType === 'SC').map((i) => i.id);
      const pageCustIds = [...new Set(invRows.map((i) => i.customerId))];
      const allCustQuery = () => tx.select(registerCustomer).from(customers).where(eq(customers.organizationId, organizationId)).orderBy(asc(customers.businessName));
      const pageCustQuery = () => pageCustIds.length > 0
        ? tx.select(registerCustomer).from(customers).where(and(eq(customers.organizationId, organizationId), inArray(customers.id, pageCustIds)))
        : Promise.resolve([]);

      const [lineCountRows, sliceRows, custRows, prodRows, lotRows, balByCust, scSummaryById, priceLists] = await Promise.all([
        invIds.length > 0 ? tx.select({ invoiceId: salesInvoiceLines.invoiceId, cnt: sql<number>`COUNT(*)::int` }).from(salesInvoiceLines).where(and(eq(salesInvoiceLines.organizationId, organizationId), inArray(salesInvoiceLines.invoiceId, invIds))).groupBy(salesInvoiceLines.invoiceId) : Promise.resolve([]),
        invIds.length > 0 ? tx.select({ documentId: invoiceUnitSlices.documentId, businessUnitId: invoiceUnitSlices.businessUnitId }).from(invoiceUnitSlices).where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'SI'), inArray(invoiceUnitSlices.documentId, invIds))) : Promise.resolve([]),
        slim ? pageCustQuery() : allCustQuery(),
        slim ? Promise.resolve([]) : tx.select({
          id: products.id, code: products.code, name: products.name, salePriceMinor: products.salePriceMinor, defaultBusinessUnitId: products.defaultBusinessUnitId,
        }).from(products).where(eq(products.organizationId, organizationId)).orderBy(asc(products.code)),
        !defaults ? Promise.resolve([]) : tx.select({ id: stockLots.id, productId: stockLots.productId, lotCode: stockLots.lotCode, serialNumber: stockLots.serialNumber, qtyRemainingBase: stockLots.qtyRemainingBase, supplierWarrantyUntil: stockLots.supplierWarrantyUntil }).from(stockLots).where(and(eq(stockLots.organizationId, organizationId), eq(stockLots.warehouseId, defaults.mainWarehouseId), sql`${stockLots.qtyRemainingBase} > 0`)),
        slim ? Promise.resolve(new Map<string, bigint>()) : queryPartyBalancesAsOfTx(tx, organizationId, 'customer'),
        loadSalesCreditSummariesTx(tx, organizationId, pageScIds),
        canSi ? listActivePriceListsSummaryTx(tx, organizationId) : Promise.resolve([]),
      ]);
      const custPriceMap = !slim && custRows.length > 0
        ? await getCustomerPriceListMapTx(tx, organizationId, custRows.map((c) => c.id))
        : new Map<string, string>();

      const custById = new Map(custRows.map((c) => [c.id, c]));
      const unitById = new Map(unitRows.map((u) => [u.id, u.name]));
      const lineCountByInv = new Map(lineCountRows.map((r) => [r.invoiceId, r.cnt]));
      const divsByInv = new Map<string, string[]>();

      for (const s of sliceRows) {
        const list = divsByInv.get(s.documentId) ?? [];

        divsByInv.set(s.documentId, [...new Set([...list, unitById.get(s.businessUnitId) ?? 'Unit'])]);
      }

      const lotsByProd = new Map<string, Array<{ id: string; lotCode: string; serialNumber: string | null; qtyRemaining: number; supplierWarrantyUntil: string | null }>>();

      for (const l of lotRows) {
        const qty = Number(l.qtyRemainingBase);

        if (qty > 0) {
          const item = { id: l.id, lotCode: l.lotCode, serialNumber: l.serialNumber, qtyRemaining: qty, supplierWarrantyUntil: l.supplierWarrantyUntil };

          const list = lotsByProd.get(l.productId) ?? [];

          list.push(item);
          lotsByProd.set(l.productId, list);
        }
      }

      return {
        totalOpen: minorToNumber(BigInt(totalRow?.open ?? '0')),
        totalInvoices: totalRow?.cnt ?? invRows.length,
        invoices: invRows.map((i) => {
          const c = custById.get(i.customerId);
          const scSummary = i.docType === 'SC' ? scSummaryById.get(i.id) : undefined;

          return {
            id: i.id, docType: i.docType, origin: i.origin, invoiceNumber: i.invoiceNumber,
            reference: i.reference ?? '', notes: i.notes ?? '',
            customerId: i.customerId, customerName: c?.businessName ?? 'Customer',
            customerAccountNo: c?.accountNumber ?? '', invoiceDate: i.invoiceDate, dueDate: i.dueDate,
            subtotal: minorToNumber(i.subtotalMinor), discount: minorToNumber(i.discountMinor),
            tax: minorToNumber(i.taxMinor), total: minorToNumber(i.totalMinor),
            paid: minorToNumber(i.paidMinor), credited: minorToNumber(i.creditedMinor),
            balanceDue: minorToNumber(i.balanceDueMinor), status: i.status,
            daysPastDue: calcDaysPastDue(todayIso, i.dueDate, i.docType, i.status, i.balanceDueMinor),
            divisions: divsByInv.get(i.id) ?? [], lineCount: lineCountByInv.get(i.id) ?? 0,
            returnItems: scSummary?.items, restockType: scSummary?.restockType, journalEntryId: i.journalEntryId,
          };
        }),
        customers: !canSi ? [] : custRows.map((c) => ({
          id: c.id, accountNumber: c.accountNumber, name: c.businessName, phone: c.phone ?? '',
          termDays: c.termDays, creditLimit: minorToNumber(c.creditLimitMinor),
          openBalance: minorToNumber(balByCust.get(c.id) ?? 0n), defaultDiscountPct: c.defaultDiscountBps / 100,
          priceListId: custPriceMap.get(c.id) ?? null,
        })),
        priceLists,
        products: prodRows.map((p) => {
          const prodLots = lotsByProd.get(p.id) ?? [];

          return {
            id: p.id, code: p.code, name: p.name, salePrice: minorToNumber(p.salePriceMinor),
            defaultBusinessUnitId: p.defaultBusinessUnitId,
            stockOnHand: prodLots.reduce((a, b) => a + b.qtyRemaining, 0), lots: prodLots,
          };
        }),
        businessUnits: unitRows.map((u) => ({ id: u.id, code: u.code, name: u.name, status: u.status })),
        supportsSplitReceipts: true,
        bankAccounts: acctRows,
        salespeople: empRows.map((e) => ({ id: e.id, name: e.name, commissionRatePct: e.commissionRateBps / 100 })),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
