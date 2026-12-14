import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';

export interface ProjectsBudgetsOverviewDto {
  today: string;
  currentFiscalYear: string;
  projects: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    startDate: string | null;
    endDate: string | null;
    budget: number;
    revenue: number;
    costOfSales: number;
    operatingExpenses: number;
    netProfit: number;
    budgetUsedPct: number;
  }>;
  budgets: Array<{
    id: string;
    name: string;
    fiscalYear: string;
    projectId: string | null;
    startDate: string;
    endDate: string;
    totalBudgetIncome: number;
    totalActualIncome: number;
    totalBudgetExpense: number;
    totalActualExpense: number;
    netBudgetProfit: number;
    netActualProfit: number;
    rows: Array<{
      accountCode: string;
      accountName: string;
      category: string;
      budget: number;
      actual: number;
      variance: number;
      utilizationPct: number;
      favorable: boolean;
    }>;
  }>;
  pnlAccounts: Array<{ code: string; name: string; category: string }>;
  businessUnits: Array<{ id: string; code: string; name: string }>;
}

export const projectsBudgetsApi = {
  getOverview: (signal?: AbortSignal) => requestJson<ProjectsBudgetsOverviewDto>('/api/projects-budgets/overview', { signal }),
  createProject: (body: Record<string, unknown>) =>
    requestJson<{ ok: boolean; project: { code: string } }>('/api/projects-budgets/projects', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createBudget: (body: Record<string, unknown>) =>
    requestJson<{ ok: boolean; budget: { name: string } }>('/api/projects-budgets/budgets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export function useProjectsBudgetsOverview(enabled = true) {
  return useQuery({
    enabled,
    queryKey: queryKeys.projectsBudgetsOverview,
    queryFn: ({ signal }) => projectsBudgetsApi.getOverview(signal),
  });
}

export function useProjectsBudgetsMutations() {
  const qc = useQueryClient();
  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: queryKeys.projectsBudgetsOverview });
  };

  return {
    createProject: useMutation({ mutationFn: projectsBudgetsApi.createProject, onSuccess: invalidate }),
    createBudget: useMutation({ mutationFn: projectsBudgetsApi.createBudget, onSuccess: invalidate }),
  };
}
