import type { PostLandedCostInput, RunAssemblyJobInput } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders } from '../../app/idempotent-mutation';

export interface ManufacturingOverviewDto {
  today: string; baseCurrency: string; hideCostAndMargin: boolean;
  summary: { bomCount: number; assemblyJobCount: number; totalLandedCharges: number; openLcExposureBase: number };
  boms: Array<{
    id: string; code: string; name: string; finishedProductId: string; finishedProductName: string; yieldQtyBase: number;
    laborCost: number; overheadCost: number; expectedWastagePct: number; componentCount: number;
  }>;
  assemblyJobs: Array<{
    id: string; jobNumber: string; jobDate: string; bomCode: string; finishedProductName: string; warehouseName: string;
    qtyProduced: number; actualWastageQty: number; lotCode: string | null; notes: string | null; materialCost: number;
    wastageLoss: number; totalCost: number; unitCost: number;
  }>;
  landedCosts: Array<{
    id: string; voucherNo: string; lcId: string | null; lcNumber: string | null; reference: string; shipmentRef?: string | null;
    date: string; allocationMethod: string; totalCharges: number; capitalized: number; cogsCatchup: number; layerCount: number;
  }>;
  lettersOfCredit: Array<{
    id: string; lcNumber: string; supplierName: string; currencyCode: string; foreignAmount: number; exchangeRate: number;
    baseAmount: number; marginDeposit: number; openDate: string; maturityDate: string; shipmentRef?: string | null;
    linkedBillId?: string | null; status: string;
  }>;
  eligibleCostLayers: Array<{
    id: string; productName: string; lotCode: string; shipmentRef?: string | null; billNumber?: string | null; layerDate: string;
    qtyIn: number; qtyRemaining: number; unitCost: number; landedPerUnit: number;
  }>;
  products: Array<{ id: string; code: string; name: string }>;
  warehouses: Array<{ id: string; code: string; name: string }>;
  suppliers: Array<{ id: string; name: string }>;
  bankAccounts: Array<{ code: string; name: string }>;
  projects: Array<{ id: string; code: string; name: string }>;
}

function post<T>(path: string, body: unknown, headers?: Record<string, string>) {
  return requestJson<T>('/api/manufacturing/' + path, { method: 'POST', headers, body: JSON.stringify(body) });
}

export const manufacturingApi = {
  getOverview: (signal?: AbortSignal) => requestJson<ManufacturingOverviewDto>('/api/manufacturing/overview', { signal }),
  createBom: (body: Record<string, unknown>, idempotencyKey?: string) =>
    post<{ ok: boolean; bom: { id: string; code: string } }>('boms', body, idempotencyHeaders(idempotencyKey)),
  runAssembly: ({ body, key }: { body: RunAssemblyJobInput; key: string }) =>
    post<{ ok: boolean; assemblyJob: { jobNumber: string } }>('assembly-jobs', body, { 'Idempotency-Key': key }),
  postLandedCost: ({ body, key }: { body: PostLandedCostInput; key: string }) =>
    post<{ ok: boolean; landedCost: { voucherNo: string } }>('landed-costs', body, { 'Idempotency-Key': key }),
  openLc: (body: Record<string, unknown>, idempotencyKey?: string) =>
    post<{ ok: boolean; lc: { lcNumber: string } }>('lcs', body, idempotencyHeaders(idempotencyKey)),
  settleLc: (id: string, body: Record<string, unknown>, idempotencyKey?: string) =>
    post<{ ok: boolean; lc: { lcNumber: string; status: string } }>(`lcs/${id}/settle`, body, idempotencyHeaders(idempotencyKey)),
};
