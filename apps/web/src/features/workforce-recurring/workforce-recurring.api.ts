import { requestJson } from '../../app/http-client';

type Account = { code: string; name: string };
type Body = Record<string, unknown>;

export interface WorkforceOverviewDto {
  today: string;
  employees: Array<{ id: string; code: string; name: string; phone: string | null; commissionRatePct: number; status: string }>;
  targets: Array<{ id: string; employeeName: string; revenueTarget: number; actualRevenue: number; attainmentPct: number }>;
  payouts: Array<{ id: string; voucherNo: string; employeeName: string; commission: number; status: string }>;
  bankAccounts: Account[];
}

export interface RecurringOverviewDto {
  today: string;
  missedCount: number;
  moreDue: boolean;
  queueLimit: number;
  missedQueue: Array<{
    next: boolean;
    pattern: string;
    templateId: string;
    templateName: string;
    templateType: string;
    scheduledDate: string;
    processAsDraft: boolean;
  }>;
  templates: Array<{
    id: string;
    name: string;
    templateType: string;
    processAsDraft: boolean;
    pattern: string;
    nextRunDate: string | null;
    status: string;
  }>;
  executions: Array<{
    id: string;
    templateName: string;
    scheduledDate: string;
    status: string;
    generatedVoucherNo: string | null;
    executedAt: string | null;
  }>;
  expenseAccounts: Account[];
  bankAccounts: Account[];
}

export type RecurringExecution = RecurringOverviewDto['executions'][number] & {
  templateId: string;
  templateType: string;
  pattern: string;
};

type Payout = { ok: boolean; payout: { voucherNo: string } };

function send<T>(url: string, method: 'POST' | 'PATCH', body: Body) {
  return requestJson<T>(url, { method, body: JSON.stringify(body) });
}

export const workforceRecurringApi = {
  getHistory: (query: string, signal?: AbortSignal) =>
    requestJson<{ total: number; rows: RecurringExecution[] }>(`/api/recurring/history?${query}`, { signal }),
  getWorkforce: (signal?: AbortSignal) => requestJson<WorkforceOverviewDto>('/api/workforce/overview', { signal }),
  getRecurring: (signal?: AbortSignal) => requestJson<RecurringOverviewDto>('/api/recurring/overview', { signal }),
  createEmployee: (body: Body) => send<{ ok: boolean; employee: { code: string } }>('/api/workforce/employees', 'POST', body),
  updateEmployee: (id: string, body: Body) => send<{ ok: boolean }>(`/api/workforce/employees/${id}`, 'PATCH', body),
  createTarget: (body: Body) => send<{ ok: boolean }>('/api/workforce/targets', 'POST', body),
  accrueCommission: (body: Body) => send<Payout>('/api/workforce/commissions/accrue', 'POST', body),
  payCommission: (id: string, body: Body) => send<Payout>(`/api/workforce/commissions/${id}/pay`, 'POST', body),
  createTemplate: (body: Body) => send<{ ok: boolean; template: { name: string } }>('/api/recurring/templates', 'POST', body),
  updateTemplateStatus: (id: string, status: 'active' | 'paused' | 'cancelled') =>
    send<{ ok: boolean }>(`/api/recurring/templates/${id}/status`, 'PATCH', { status }),
  executeTemplate: (id: string, scheduledDate?: string) =>
    send<{ ok: boolean; replayed: boolean; execution: { voucherNo: string; status: string } }>(
      `/api/recurring/templates/${id}/execute`, 'POST', { scheduledDate },
    ),
  runDue: (body: Body) => send<{ ok: boolean; executedCount: number; failedCount: number }>('/api/recurring/run-due', 'POST', body),
};
