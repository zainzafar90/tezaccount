import { and, asc, eq, inArray } from 'drizzle-orm';
import { computeDocumentLinePricing, defaultSalesDiscountBps, quotationMachine, salesOrderMachine, transition } from '@tezaccount/accounting-core';
import { auditLogs, businessUnits, customers, employees, products, salesOrderLines, salesOrders, type TezAccountTx } from '@tezaccount/db';
import {
  isWithinPgBigIntMinor, minorStringToBigInt, minorToDecimalString, minorToNumber, pctToBps, toMinor, type CreateSalesPipelineDocInput,
} from '@tezaccount/shared';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { requestDocumentReviewTx } from '../governance/document-review.js';
import { lookupCustomerPriceOverridesTx } from '../inventory/price-lists-helpers.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { assertDateNotLockedTx } from '../ledger/lock-date.helper.js';
import { assertActorInvoiceGuardrailsTx, type InvoicePriceActor } from './invoice-guard.helper.js';

type PipelineLineInput = CreateSalesPipelineDocInput['lines'][number];
type PricedPipelineLine = ReturnType<typeof priceLine>;

function priceLine(
  line: PipelineLineInput,
  idx: number,
  ctx: { prod: typeof products.$inferSelect; customerDiscountBps: number; fallbackUnitId: string; tier?: { customPriceMinor: bigint; overrideDiscounts: boolean } }
) {
  const { prod, tier } = ctx;
  const qtyOrdered = minorToDecimalString(toMinor(line.qty, 4), 4);
  const permittedPrice = tier ? tier.customPriceMinor : prod.salePriceMinor;
  const unitPriceMinor = line.unitPriceMajor !== undefined ? toMinor(line.unitPriceMajor) : permittedPrice;
  const permittedDiscountBps = defaultSalesDiscountBps(ctx.customerDiscountBps, prod.itemDiscountBps, tier?.overrideDiscounts);
  const enteredDiscountBps = pctToBps(line.itemDiscountPct);
  const taxBps = pctToBps(line.taxPct);
  const priced = computeDocumentLinePricing({
    qty: Number(qtyOrdered), unitPriceMinor, taxBps,
    itemDiscountBps: enteredDiscountBps > 0 ? enteredDiscountBps : permittedDiscountBps,
    customerDiscountBps: tier?.overrideDiscounts ? 0 : ctx.customerDiscountBps,
  });

  return {
    lineNo: idx + 1, productId: prod.id, businessUnitId: line.businessUnitId ?? prod.defaultBusinessUnitId ?? ctx.fallbackUnitId,
    qtyOrdered, unitPriceMinor, permittedPrice, discountBps: priced.appliedDiscountBps, permittedDiscountBps, taxBps,
    grossMinor: priced.grossMinor, lineTotalMinor: priced.lineTotalMinor,
  };
}

export async function priceSalesPipelineLinesTx(
  tx: TezAccountTx,
  params: InvoicePriceActor & { organizationId: string; customerId: string; salespersonId?: string | null; lines: PipelineLineInput[] }
) {
  const { organizationId, lines } = params;
  const [[customer], unitRows, priceOverrides] = await Promise.all([
    tx.select().from(customers).where(and(eq(customers.id, params.customerId), eq(customers.organizationId, organizationId))).limit(1),
    tx.select().from(businessUnits).where(eq(businessUnits.organizationId, organizationId)).orderBy(asc(businessUnits.id)).for('share'),
    lookupCustomerPriceOverridesTx(tx, organizationId, params.customerId),
  ]);

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  if (params.salespersonId) {
    const [emp] = await tx.select({ id: employees.id }).from(employees)
      .where(and(eq(employees.id, params.salespersonId), eq(employees.organizationId, organizationId))).limit(1);

    if (!emp) {
      throw new NotFoundError('Salesperson not found in organization');
    }
  }

  const prodIds = [...new Set(lines.map((l) => l.productId))];
  const prodRows = await tx.select().from(products).where(and(eq(products.organizationId, organizationId), inArray(products.id, prodIds)));
  const prodById = new Map(prodRows.map((p) => [p.id, p]));
  const unitById = new Map(unitRows.map((u) => [u.id, u]));
  const activeUnits = unitRows.filter((u) => u.status === 'active').sort((a, b) => a.priorityRank - b.priorityRank);
  const fallbackUnitId = activeUnits.find((u) => u.isDefault)?.id ?? activeUnits[0]?.id;

  if (!fallbackUnitId) {
    throw new DomainError('Organization requires at least one active business unit', 400, 'NO_BUSINESS_UNIT');
  }

  const prepared: PricedPipelineLine[] = [];
  let subtotalMinor = 0n;
  let totalMinor = 0n;

  for (const [idx, line] of lines.entries()) {
    const prod = prodById.get(line.productId);

    if (!prod) {
      throw new NotFoundError(`Product ${line.productId} not found`);
    }

    const priced = priceLine(line, idx, { prod, customerDiscountBps: customer.defaultDiscountBps, fallbackUnitId, tier: priceOverrides.get(prod.id) });
    const unit = unitById.get(priced.businessUnitId);

    if (!unit || unit.status !== 'active') {
      throw new DomainError(unit ? 'Cannot use an archived business division' : 'Business division not found', 400, unit ? 'ARCHIVED_BUSINESS_UNIT' : 'INVALID_BUSINESS_UNIT');
    }

    subtotalMinor += priced.grossMinor;
    totalMinor += priced.lineTotalMinor;

    if (![priced.grossMinor, subtotalMinor, priced.lineTotalMinor, totalMinor].every(isWithinPgBigIntMinor)) {
      throw new DomainError('Document amount exceeds maximum supported value', 400, 'AMOUNT_OUT_OF_RANGE');
    }

    prepared.push(priced);
  }

  await assertActorInvoiceGuardrailsTx(tx, {
    organizationId, actorId: params.actorId, isOrgAdmin: params.isOrgAdmin, permissions: params.permissions,
    lines: lines.map((l, idx) => ({
      unitPriceMajor: l.unitPriceMajor, discountPct: l.itemDiscountPct,
      resolvedUnitPriceMinor: prepared[idx]?.unitPriceMinor, permittedUnitPriceMinor: prepared[idx]?.permittedPrice,
      appliedDiscountBps: prepared[idx]?.discountBps, permittedDiscountBps: prepared[idx]?.permittedDiscountBps ?? 0,
    })),
  });

  return { customer, prepared, totalMinor };
}

export async function insertSalesPipelineLinesTx(tx: TezAccountTx, organizationId: string, orderId: string, prepared: PricedPipelineLine[]) {
  await tx.insert(salesOrderLines).values(prepared.map((p) => ({
    organizationId, orderId, lineNo: p.lineNo, productId: p.productId, businessUnitId: p.businessUnitId, qtyOrdered: p.qtyOrdered,
    unitPriceMinor: p.unitPriceMinor, discountBps: p.discountBps, taxBps: p.taxBps, lineTotalMinor: p.lineTotalMinor,
  })));
}

export function salesPipelineLineDtos(prepared: PricedPipelineLine[]) {
  return prepared.map((p) => ({
    productId: p.productId, businessUnitId: p.businessUnitId, qtyOrdered: p.qtyOrdered,
    unitPriceMinor: p.unitPriceMinor.toString(), discountBps: p.discountBps, taxBps: p.taxBps, lineTotalMinor: p.lineTotalMinor.toString(),
  }));
}

export async function createSalesPipelineDocTx(
  tx: TezAccountTx,
  input: CreateSalesPipelineDocInput & InvoicePriceActor & { organizationId: string }
) {
  const { organizationId, actorId, isOrgAdmin, permissions, ...payload } = input;

  await assertDateNotLockedTx(tx, organizationId, actorId, payload.docDate);

  const defaults = await resolveTenantDefaultsTx(tx, organizationId);
  const { customer, prepared, totalMinor } = await priceSalesPipelineLinesTx(tx, {
    organizationId, actorId, isOrgAdmin, permissions, customerId: payload.customerId, salespersonId: payload.salespersonId, lines: payload.lines,
  });

  const mismatchTotal = payload.expectedTotalMinor !== undefined && minorStringToBigInt(payload.expectedTotalMinor) !== totalMinor;
  const mismatchLines = payload.expectedLines !== undefined && (
    payload.expectedLines.length !== prepared.length || payload.expectedLines.some((exp, idx) => {
      const actual = prepared[idx];

      return !actual || actual.productId !== exp.productId || actual.qtyOrdered !== exp.qtyOrdered
        || (Boolean(exp.businessUnitId) && actual.businessUnitId !== exp.businessUnitId)
        || actual.unitPriceMinor.toString() !== exp.unitPriceMinor || actual.discountBps !== exp.discountBps
        || actual.taxBps !== exp.taxBps || actual.lineTotalMinor.toString() !== exp.lineTotalMinor;
    })
  );

  if (mismatchTotal || mismatchLines) {
    throw new DomainError('Prices or discounts changed. Review the updated totals before saving.', 412, 'PIPELINE_PRICE_CHANGED');
  }

  const docNumber = await nextDocumentNumberTx(tx, organizationId, defaults.branchId, payload.docType, payload.docDate);
  let initialStatus = payload.docType === 'SQ' ? quotationMachine.initial : 'approved';

  if (payload.requestApproval) {
    initialStatus = payload.docType === 'SQ'
      ? transition(quotationMachine, quotationMachine.initial, 'SUBMIT', { lineCount: prepared.length }).to
      : salesOrderMachine.initial;
  }

  const [doc] = await tx
    .insert(salesOrders)
    .values({
      organizationId, branchId: defaults.branchId, docType: payload.docType, docNumber, customerId: customer.id,
      salespersonId: payload.salespersonId ?? null, docDate: payload.docDate, dueDate: payload.dueDate ?? null,
      reference: payload.reference?.trim() || null, totalMinor, status: initialStatus, notes: payload.notes ?? null,
    })
    .returning();

  if (!doc) {
    throw new DomainError('Failed to create sales document', 500, 'SALES_DOC_FAILED');
  }

  await insertSalesPipelineLinesTx(tx, organizationId, doc.id, prepared);

  if (payload.requestApproval) {
    await requestDocumentReviewTx(tx, organizationId, actorId, { type: payload.docType, id: doc.id });
  }

  await tx.insert(auditLogs).values({
    organizationId, actorId, eventType: 'create', entityType: payload.docType === 'SQ' ? 'sales_quotation' : 'sales_order', entityId: doc.id,
    diffJson: { docNumber, reference: doc.reference, totalMinor: totalMinor.toString(), lineCount: prepared.length, priceValidated: true },
  });

  return {
    id: doc.id, docType: doc.docType, docNumber, reference: doc.reference ?? null,
    total: minorToNumber(totalMinor), totalMinor: totalMinor.toString(), status: doc.status, version: doc.version,
    lines: salesPipelineLineDtos(prepared),
  };
}
