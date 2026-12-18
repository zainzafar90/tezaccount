import { useTenantQuery } from '../../app/use-tenant-query';
import type { ReportHintCode, ReportLocale, ReportPaper, ReportTitleParams, RunReportInput } from '@tezaccount/shared';
import { ApiHttpError, fetchWithNetworkError, requestJson, serverErrorMessage } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';

export interface ReportEngineItem {
  id: string;
  name: string;
  category: string;
  presetCount: number;
  planRequired: string;
  supportsCashBasis?: boolean;
  partyScope?: 'customer' | 'supplier' | 'both';
  description: string;
  samplePresets: string[];
  entitled: boolean;
}

export interface ReportsCatalogResponse {
  planCode: string;
  planName?: string;
  enabledAddons?: string[];
  totalEngines: number;
  totalPresets: number;
  engines: ReportEngineItem[];
}

export interface ReportColumn {
  key: string;
  label: string;
  type?: 'string' | 'number';
}

export interface ReportRunResult {
  engineId: string;
  title: string;
  presetName: string;
  basis: 'accrual' | 'cash';
  generatedAt: string;
  emptyReason: 'ok' | 'empty_period' | 'missing_prerequisite';
  nextStepHint?: string;
  hintCode?: ReportHintCode;
  titleParams?: ReportTitleParams;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | null>>;
  totals: Record<string, string | number>;
}

export type RunReportPayload = Omit<RunReportInput, 'dataset'> & { dataset?: RunReportInput['dataset'] };

export function fetchReportsCatalog(signal?: AbortSignal): Promise<ReportsCatalogResponse> {
  return requestJson<ReportsCatalogResponse>('/api/reports/catalog', { signal });
}

export function runReportEngineApi(payload: RunReportPayload): Promise<{ ok: boolean; report: ReportRunResult }> {
  return requestJson('/api/reports/run', { method: 'POST', body: JSON.stringify(payload) });
}

export async function downloadReportExport(payload: RunReportPayload & { format: 'xlsx' | 'csv' | 'pdf'; locale: ReportLocale; paper?: ReportPaper }): Promise<void> {
  const res = await fetchWithNetworkError('/api/reports/export', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const serverMessage = serverErrorMessage(await res.text());

    throw serverMessage
      ? new ApiHttpError(serverMessage, res.status)
      : new ApiHttpError(`Export failed (${res.status})`, res.status, { code: 'httpStatus', params: { status: res.status } });
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `${payload.engineId}.${payload.format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function useReportsCatalog() {
  return useTenantQuery({
    queryKey: queryKeys.reportsCatalog,
    branchScoped: false,
    queryFn: ({ signal }) => fetchReportsCatalog(signal),
  });
}
