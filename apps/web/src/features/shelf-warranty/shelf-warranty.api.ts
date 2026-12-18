import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { requestJson } from '../../app/http-client';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import type { LotSeverity } from '../khata/khata.types';

export interface ShelfWarrantyLotItem {
  id: string;
  serialNumber?: string | null;
  lotCode: string;
  warehouseId: string;
  warehouseName?: string;
  warehouseType: string;
  productId: string;
  productName: string;
  businessUnitName: string;
  supplierId?: string | null;
  supplierName: string;
  sourceDocType?: string | null;
  sourceDocNumber?: string | null;
  linkedClaimId?: string | null;
  linkedClaimNumber?: string | null;
  linkedClaimOpen?: boolean;
  receivedDate: string;
  qtyRemaining: number;
  unitCost: number;
  stockValue: number;
  supplierWarrantyUntil: string | null;
  shelfExpiryDate: string | null;
  severity: LotSeverity;
  supplierDaysRemaining: number | null;
  physicalDaysRemaining: number | null;
  ifSoldTodayClaimExpiresAt: string | null;
  ifSoldTodayWarning: string | null;
}

export interface ShelfWarrantyClaimItem {
  id: string;
  claimNumber: string;
  claimDate: string;
  productName: string;
  businessUnitName: string;
  serialNumber?: string | null;
  lotCode: string | null;
  replacementLots?: Array<{ lotId: string; lotCode: string; serialNumber: string | null; qty: number }>;
  qty: number;
  supplierId?: string | null;
  supplierName?: string | null;
  customerName?: string | null;
  sourceInvoiceNumber?: string | null;
  quarantineLotId?: string | null;
  resolution: string;
  approvedAmount: number;
  unitCost: number;
  eligibilityStatus: string;
  eligibilitySummary: string;
  supplierRmaStatus: string;
  interUnitClearings: Array<{ fromUnitName: string; toUnitName: string; amount: number }>;
  reason: string;
  notes?: string | null;
}

export interface ShelfWarrantyResponse {
  lots: ShelfWarrantyLotItem[];
  claims: ShelfWarrantyClaimItem[];
  totalClaims: number;
  filteredApprovedTotal: number;
}

export type RmaOutcome = 'supplier_replacement' | 'supplier_credit' | 'written_off';

interface SettlePayloadBase {
  settledDate: string;
  outcome: RmaOutcome;
  replacementSerial?: string;
  supplierId?: string;
  notes?: string;
}

export interface SettleRmaPayload extends SettlePayloadBase {
  claimId: string;
}

export interface SettleQuarantineLotPayload extends SettlePayloadBase {
  lotId: string;
  qty?: number;
}

export interface ClaimsPageParams {
  limit: number;
  offset: number;
  q?: string;
}

function fetchShelfWarranty(params: ClaimsPageParams, signal?: AbortSignal): Promise<ShelfWarrantyResponse> {
  const qs = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });

  if (params.q) {
    qs.set('q', params.q);
  }

  return requestJson<ShelfWarrantyResponse>(`/api/inventory/shelf-warranty?${qs.toString()}`, { signal });
}

function postSettleSupplierRma(
  payload: SettleRmaPayload
): Promise<{ ok: boolean; claimNumber: string; supplierRmaStatus: string }> {
  return requestJson('/api/claims/settle-rma', {
    method: 'POST',
    headers: { 'Idempotency-Key': `rma-${payload.claimId}-${payload.outcome}` },
    body: JSON.stringify(payload),
  });
}

function postSettleQuarantineLot(
  payload: SettleQuarantineLotPayload
): Promise<{ ok: boolean; lotId: string; lotCode: string; voucherNo: string; outcome: RmaOutcome }> {
  return requestJson('/api/claims/settle-quarantine-lot', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function useShelfWarranty(params: ClaimsPageParams) {
  return useTenantQuery({
    queryKey: [...queryKeys.shelfWarranty, params],
    queryFn: ({ signal }) => fetchShelfWarranty(params, signal),
    placeholderData: keepPreviousData,
  });
}

function useSettleMutation<TPayload, TData>(mutationFn: (payload: TPayload) => Promise<TData>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      invalidateLedgerQueries(queryClient);
    },
  });
}

export function useSettleSupplierRma() {
  return useSettleMutation(postSettleSupplierRma);
}

export function useSettleQuarantineLot() {
  return useSettleMutation(postSettleQuarantineLot);
}
