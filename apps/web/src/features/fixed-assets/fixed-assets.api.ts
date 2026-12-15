import { requestJson } from '../../app/http-client';
import { idempotencyHeaders } from '../../app/idempotent-mutation';

export interface FixedAssetsOverviewDto {
  today: string;
  hideCostAndMargin?: boolean;
  currentPeriodYm: string;
  summary: { activeCount: number; totalCost: number; totalAccumulatedDep: number; totalNetBookValue: number };
  assets: Array<{
    id: string;
    assetCode: string;
    name: string;
    category?: string;
    branchName?: string;
    sourceBillNumber?: string | null;
    acquisitionDate: string;
    method: string;
    depreciationStartPolicy?: string;
    usefulLifeMonths: number;
    cost: number;
    openingAccumulatedDep?: number;
    accumulatedDep: number;
    netBookValue: number;
    status: string;
  }>;
  depreciationRuns: Array<{
    id: string;
    assetCode: string;
    assetName: string;
    category?: string;
    periodYm: string;
    runDate: string;
    method: string;
    depreciation: number;
    nbvAfter: number;
  }>;
  branches?: Array<{ id: string; code: string; name: string }>;
  assetAccounts?: Array<{ code: string; name: string }>;
  bankAccounts: Array<{ code: string; name: string }>;
}

export type FixedAssetRow = FixedAssetsOverviewDto['assets'][number];

function postIdempotent<T>(url: string, body: Record<string, unknown>, idempotencyKey?: string) {
  return requestJson<T>(url, { method: 'POST', headers: idempotencyHeaders(idempotencyKey), body: JSON.stringify(body) });
}

export const fixedAssetsApi = {
  getOverview: (signal?: AbortSignal) => requestJson<FixedAssetsOverviewDto>('/api/fixed-assets/overview', { signal }),
  register: (body: Record<string, unknown>, idempotencyKey?: string) =>
    postIdempotent<{ ok: boolean; asset: { assetCode: string } }>('/api/fixed-assets', body, idempotencyKey),
  runDepreciation: (body: Record<string, unknown>, idempotencyKey?: string) =>
    postIdempotent<{ ok: boolean; processedCount: number }>('/api/fixed-assets/depreciation/run', body, idempotencyKey),
  dispose: (id: string, body: Record<string, unknown>, idempotencyKey?: string) =>
    postIdempotent<{ ok: boolean; asset: { assetCode: string; gainLoss: number } }>(`/api/fixed-assets/${id}/dispose`, body, idempotencyKey),
};
