import { createSalesPipelineDocSchema } from '@tezaccount/shared';
import { ApiHttpError } from '../../app/http-client';
import type { ExpectedSalesLinePricing, SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';
import type { approveQuotationToInvoice, createPipelineDocument, QuotationDetailResponse } from './quotations.api';

export type PipelineCreatePayload = Parameters<typeof createPipelineDocument>[0];
export type QuoteApprovePayload = Parameters<typeof approveQuotationToInvoice>[1];

export interface FrozenPipelineCreate {
  signature: string;
  payload: PipelineCreatePayload;
  ambiguous: boolean;
}

export interface FrozenQuoteApproval {
  quoteId: string;
  version: number;
  payload: QuoteApprovePayload;
  ambiguous: boolean;
}

export function buildPipelinePriceGuard(
  docType: 'SQ' | 'SO',
  requestApproval: boolean,
  totals: { estimatedTotalMinor: bigint; pricedLines: readonly ExpectedSalesLinePricing[] },
  enforceQuoteGuard = false
) {
  if (!((docType === 'SO' && !requestApproval) || enforceQuoteGuard)) {
    return {};
  }

  return {
    expectedTotalMinor: totals.estimatedTotalMinor.toString(),
    expectedLines: totals.pricedLines.map((line) => ({
      productId: line.productId,
      businessUnitId: line.businessUnitId || undefined,
      qtyOrdered: line.qtyOrdered,
      unitPriceMinor: line.unitPriceMinor,
      discountBps: line.discountBps,
      taxBps: line.taxBps,
      lineTotalMinor: line.lineTotalMinor,
    })),
  };
}

export function pipelineCreateSignature(payload: Omit<PipelineCreatePayload, 'idempotencyKey' | 'expectedTotalMinor' | 'expectedLines'>): string {
  return JSON.stringify(payload);
}

export function freezePipelineCreatePayload(
  existing: FrozenPipelineCreate | null,
  draftPayload: Omit<PipelineCreatePayload, 'idempotencyKey' | 'expectedTotalMinor' | 'expectedLines'>,
  priceGuard: ReturnType<typeof buildPipelinePriceGuard>,
  newKey: () => string
): FrozenPipelineCreate {
  const signature = pipelineCreateSignature(draftPayload);

  if (existing) {
    if (existing.signature === signature) {
      return existing;
    }

    throw new Error('Previous submission is unresolved. Retry without edits or reload the register before creating a new document.');
  }

  const candidate = { ...draftPayload, ...priceGuard };

  if (!createSalesPipelineDocSchema.safeParse(candidate).success) {
    throw new Error('Check document fields (such as reference length or dates) before saving.');
  }

  return { signature, payload: { ...candidate, idempotencyKey: newKey() }, ambiguous: false };
}

const POST_IDEMPOTENCY_PIPELINE_CODES = new Set([
  'PIPELINE_PRICE_CHANGED', 'INVALID_ORDER_INVOICE_DATE', 'STALE_VERSION', 'INVALID_TRANSITION',
  'EMPTY_QUOTE', 'INSUFFICIENT_STOCK', 'CREDIT_LIMIT_EXCEEDED', 'CREDIT_LIMIT_NOT_SET',
  'DISCOUNT_OVERRIDE_FORBIDDEN', 'PRICE_OVERRIDE_FORBIDDEN', 'PRICE_AND_DISCOUNT_OVERRIDE_FORBIDDEN',
  'FOREIGN_SALES_UNSUPPORTED',
]);

export function isDefinitivePipelineError(error: unknown, ambiguous = false): boolean {
  if (!(error instanceof ApiHttpError)) {
    return false;
  }

  const provenPostIdempotency = error.status === 412 || (Boolean(error.apiCode) && POST_IDEMPOTENCY_PIPELINE_CODES.has(error.apiCode ?? ''));

  if (ambiguous) {
    return provenPostIdempotency;
  }

  if (error.status === 409) {
    return provenPostIdempotency;
  }

  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

export async function runFrozenPipelineCreate<T>(
  refs: { pending: { current: FrozenPipelineCreate | null }; idem: { current: string } },
  draftPayload: Omit<PipelineCreatePayload, 'idempotencyKey' | 'expectedTotalMinor' | 'expectedLines'>,
  priceGuard: ReturnType<typeof buildPipelinePriceGuard>,
  execute: (payload: PipelineCreatePayload) => Promise<T>
): Promise<T> {
  const frozen = freezePipelineCreatePayload(refs.pending.current, draftPayload, priceGuard, () => refs.idem.current);

  refs.pending.current = frozen;

  try {
    const res = await execute(frozen.payload);

    refs.pending.current = null;
    refs.idem.current = crypto.randomUUID();

    return res;
  } catch (err) {
    if (isDefinitivePipelineError(err, frozen.ambiguous)) {
      refs.pending.current = null;
      refs.idem.current = crypto.randomUUID();
    } else {
      refs.pending.current = { ...frozen, ambiguous: true };
    }

    throw err;
  }
}

export async function runFrozenApproveQuote<T>(
  pendingRef: { current: FrozenQuoteApproval | null },
  resolveTarget: () => Promise<{ quoteId: string; version: number; payload: QuoteApprovePayload } | null>,
  execute: (vars: { quoteId: string; payload: QuoteApprovePayload }) => Promise<T>
): Promise<T | null> {
  let frozen = pendingRef.current;

  if (!frozen) {
    const target = await resolveTarget();

    if (!target) {
      return null;
    }

    frozen = { ...target, ambiguous: false };
    pendingRef.current = frozen;
  }

  try {
    const res = await execute({ quoteId: frozen.quoteId, payload: frozen.payload });

    pendingRef.current = null;

    return res;
  } catch (err) {
    if (isDefinitivePipelineError(err, frozen.ambiguous)) {
      pendingRef.current = null;
    } else {
      pendingRef.current = { ...frozen, ambiguous: true };
    }

    throw err;
  }
}

export function hydrateQuotationLines(detail: QuotationDetailResponse): SalesDraftLine[] {
  return detail.lines.map((l) => ({
    key: l.id, productId: l.productId, lotId: '', businessUnitId: l.businessUnitId,
    qty: String(l.qty), unitPrice: l.unitPriceMajor ?? String(l.unitPrice),
    discountPct: String(l.discountPct), taxRatePct: String(l.taxRatePct),
  }));
}

export function hasPendingImmediateReceipt(
  docType: 'SQ' | 'SO',
  requestApproval: boolean,
  isEditable: boolean,
  rcp: { open: boolean; amount: string }
): boolean {
  return docType === 'SQ' && !requestApproval && isEditable && rcp.open && rcp.amount.trim().length > 0;
}

export async function saveOrUpdateQuotationDoc<
  TUpdate extends { id: string; version: number },
  TCreate extends { id: string; version: number },
>(params: {
  existing: { id: string; version: number; docType: 'SQ' | 'SO' } | null;
  docType: 'SQ' | 'SO';
  savedQuoteRef: { current: { id: string; version: number; docType: 'SQ' | 'SO' } | null };
  pendingCreateRef: { current: FrozenPipelineCreate | null };
  idemRef: { current: string };
  createDraft: Omit<PipelineCreatePayload, 'idempotencyKey' | 'expectedTotalMinor' | 'expectedLines'>;
  priceGuard: ReturnType<typeof buildPipelinePriceGuard>;
  update: (quoteId: string, expectedVersion: number) => Promise<TUpdate>;
  create: (payload: PipelineCreatePayload) => Promise<TCreate>;
}): Promise<TUpdate | TCreate> {
  const target = params.existing ?? params.savedQuoteRef.current;

  if (target) {
    if (target.docType !== params.docType) {
      throw new Error('This document is already saved with a different document type.');
    }

    const updated = await params.update(target.id, target.version);

    params.savedQuoteRef.current = { id: updated.id, version: updated.version, docType: target.docType };

    return updated;
  }

  const created = await runFrozenPipelineCreate(
    { pending: params.pendingCreateRef, idem: params.idemRef },
    params.createDraft,
    params.priceGuard,
    params.create
  );

  params.savedQuoteRef.current = params.docType === 'SQ' ? { id: created.id, version: created.version, docType: 'SQ' } : null;

  return created;
}
