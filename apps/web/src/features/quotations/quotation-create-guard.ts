import { createSalesPipelineDocSchema } from '@tezaccount/shared';
import { ApiHttpError } from '../../app/http-client';
import type { ExpectedSalesLinePricing, SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';
import type { createPipelineDocument, QuotationDetailResponse } from './quotations.api';

export type PipelineCreatePayload = Parameters<typeof createPipelineDocument>[0];

export interface FrozenPipelineCreate {
  signature: string;
  payload: PipelineCreatePayload;
}

export function buildPipelinePriceGuard(
  docType: 'SQ' | 'SO',
  requestApproval: boolean,
  totals: { estimatedTotalMinor: bigint; pricedLines: readonly ExpectedSalesLinePricing[] },
  enforceQuoteGuard = false
) {
  const shouldGuard = (docType === 'SO' && !requestApproval) || enforceQuoteGuard;

  if (!shouldGuard) {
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

  return {
    signature,
    payload: { ...candidate, idempotencyKey: newKey() },
  };
}

export function isDefinitivePipelineError(error: unknown): boolean {
  if (!(error instanceof ApiHttpError)) {
    return false;
  }

  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 409 && error.status !== 429;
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
    if (isDefinitivePipelineError(err)) {
      refs.pending.current = null;
      refs.idem.current = crypto.randomUUID();
    }

    throw err;
  }
}

export function hydrateQuotationLines(detail: QuotationDetailResponse): SalesDraftLine[] {
  return detail.lines.map((l) => ({
    key: l.id,
    productId: l.productId,
    lotId: '',
    businessUnitId: l.businessUnitId,
    qty: String(l.qty),
    unitPrice: l.unitPriceMajor ?? String(l.unitPrice),
    discountPct: String(l.discountPct),
    taxRatePct: String(l.taxRatePct),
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
