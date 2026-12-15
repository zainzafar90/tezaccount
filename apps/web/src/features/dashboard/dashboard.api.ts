import { requestJson } from '../../app/http-client';

export type DashboardPeriod = 'week' | 'last_week' | 'month' | 'last_month' | 'q1' | 'q2' | 'q3' | 'q4' | 'fy' | 'all';

export interface AgingSummary {
  total: number;
}

export interface AgingChartBucket {
  key: string;
  label: string;
  count: number;
  amount: number;
}

export interface CashFlowPoint {
  month: string;
  label: string;
  cashIn: number;
  cashOut: number;
  net: number;
}

export interface StockHealthSummary {
  inStock: number;
  lowStock: number;
  outOfStock: number;
  oversold: number;
  totalSkus: number;
}

export interface TopPartyRow {
  partyId: string;
  name: string;
  openCount: number;
  balanceDue: number;
}

export interface PnlSeriesPoint {
  month: string;
  label: string;
  revenue: number;
  costOfSales: number;
  operatingExpenses: number;
  expenses: number;
  netProfit: number;
}

export interface SalesReturnsPoint {
  month: string;
  label: string;
  grossSales: number;
  returns: number;
  netSales: number;
  invoiceCount: number;
  returnCount: number;
}

export interface ExpenseBreakdownItem {
  accountCode: string;
  accountName: string;
  isCogs: boolean;
  amount: number;
}

export interface DashboardOverviewResponse {
  today: string;
  orgName: string;
  baseCurrency: string;
  branchScoped?: boolean;
  kpis: {
    cashInHand: number | null;
    receivablesOpen: number | null;
    netDebtorsGl?: number | null;
    payablesOpenBills: number | null;
    netCreditorsGl: number | null;
    stockValuation: number | null;
    revenue: number;
    expenses: number | null;
    netProfit: number | null;
    trialBalanceBalanced: boolean;
    atRiskLots: number;
    pendingPdcr: number | null;
    pendingPdcp: number | null;
    openClaimsCount: number | null;
    todaySalesCount: number;
    todaySalesAmount: number;
    overdueCustomersCount: number;
    pendingApprovalsCount: number | null;
  };
  stockHealth: StockHealthSummary;
  cashFlowSeries: CashFlowPoint[];
  pnlSeries?: PnlSeriesPoint[];
  salesReturnsSeries?: SalesReturnsPoint[];
  expenseBreakdown?: ExpenseBreakdownItem[];
  aging: { receivables: AgingSummary; payables: AgingSummary };
  agingChart: { receivables: AgingChartBucket[]; payables: AgingChartBucket[] };
  bankBalances: Array<{ code: string; name: string; balance: number }>;
  unitSummary: Array<{ id: string; code: string; name: string; collected: number; receivable: number }>;
  topCustomers: TopPartyRow[];
  topSuppliers: TopPartyRow[];
}

export function fetchDashboardOverview(
  role: string,
  period: DashboardPeriod = 'month',
  months = 6,
  branchId = '',
  signal?: AbortSignal
): Promise<DashboardOverviewResponse> {
  const params = new URLSearchParams({ role, period, months: String(months) });

  if (branchId) {
    params.set('branchId', branchId);
  }

  const qs = params.toString();

  return requestJson<DashboardOverviewResponse>(`/api/dashboard/overview?${qs}`, { signal });
}
