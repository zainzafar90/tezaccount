import type { QueryClient } from '@tanstack/react-query';
import { refreshMastersSync } from '../features/masters/masters-sync-store';
import { SESSION_QUERY_KEY } from './workspace-query-key';

export const queryKeys = {
  session: SESSION_QUERY_KEY,
  shellSummary: ['shell-summary'] as const,
  orgProfile: ['org-profile'] as const,
  masters: ['masters'] as const,
  mastersSearchRoot: ['masters-search'] as const,
  purchases: ['purchases'] as const,
  banking: ['banking'] as const,
  bankingAccounts: ['banking-accounts'] as const,
  khata: ['khata'] as const,
  accountingRoot: ['accounting'] as const,
  coaAccounts: ['accounting', 'accounts'] as const,
  accountingJournals: ['accounting', 'journals'] as const,
  accounting: (basis: string, unitFilter: string) => ['accounting', basis, unitFilter] as const,
  shelfWarranty: ['shelf-warranty'] as const,
  returnableLines: ['returnable-lines'] as const,
  warehousesOverview: ['warehouses-overview'] as const,
  taxOverview: ['tax-overview'] as const,
  fxOverview: ['fx-overview'] as const,
  fxParty: ['fx-party'] as const,
  fxExposures: ['fx-exposures'] as const,
  governanceOverview: ['governance-overview'] as const,
  manufacturingOverview: ['manufacturing-overview'] as const,
  fixedAssetsOverview: ['fixed-assets-overview'] as const,
  projectsBudgetsOverview: ['projects-budgets-overview'] as const,
  workforceOverview: ['workforce-overview'] as const,
  recurringOverview: ['recurring-overview'] as const,
  varianceTransactions: ['variance-transactions'] as const,
  reportsCatalog: ['reports-catalog'] as const,
  dashboard: (role: string, period = 'month', months = 6, branchId = '') =>
    ['dashboard', role, period, months, branchId] as const,
  dashboardRoot: ['dashboard'] as const,
  salesRegister: ['sales-register'] as const,
  documentDrafts: ['document-drafts'] as const,
  salesCustomers: ['sales-customers'] as const,
  salesReceipts: ['sales-receipts'] as const,
  customerStatementRoot: ['customer-statement'] as const,
  supplierStatementRoot: ['supplier-statement'] as const,
  salesInvoiceDetailRoot: ['sales-invoice-detail'] as const,
  invoicePreviewRoot: ['invoice-preview'] as const,
  invoiceLineContext: (productId: string, customerId: string) => ['invoice-line-context', productId, customerId] as const,
  salesInvoiceDetail: (id: string) => ['sales-invoice-detail', id] as const,
  priceLists: ['price-lists'] as const,
  salesPipeline: ['sales-pipeline'] as const,
  quotationBilling: ['quotation-billing'] as const,
  platformOverview: ['platform-overview'] as const,
  publicKhata: (token: string) => ['public-khata', token] as const,
  salesClaims: ['sales-claims'] as const,
};

const SPECULATIVE_LEDGER_ROOTS = [
  queryKeys.khata,
  queryKeys.dashboardRoot,
  queryKeys.salesRegister,
  queryKeys.salesCustomers,
  queryKeys.salesReceipts,
  queryKeys.customerStatementRoot,
  queryKeys.supplierStatementRoot,
  queryKeys.salesInvoiceDetailRoot,
  queryKeys.purchases,
] as const;

export function refreshPosProductsCache(queryClient: QueryClient): void {
  refreshMastersSync(['products']);
  void queryClient.invalidateQueries({ queryKey: queryKeys.mastersSearchRoot });
}

export async function invalidateLedgerQueries(queryClient: QueryClient): Promise<void> {
  refreshMastersSync(['products']);

  /* Cancel in-flight hover prefetches before invalidating */
  await Promise.all(SPECULATIVE_LEDGER_ROOTS.map((queryKey) => queryClient.cancelQueries({ queryKey })));

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.shellSummary }),
    queryClient.invalidateQueries({ queryKey: queryKeys.khata }),
    queryClient.invalidateQueries({ queryKey: queryKeys.mastersSearchRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboardRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.banking }),
    queryClient.invalidateQueries({ queryKey: queryKeys.bankingAccounts }),
    queryClient.invalidateQueries({ queryKey: queryKeys.salesRegister }),
    queryClient.invalidateQueries({ queryKey: queryKeys.documentDrafts }),
    queryClient.invalidateQueries({ queryKey: queryKeys.salesCustomers }),
    queryClient.invalidateQueries({ queryKey: queryKeys.salesReceipts }),
    queryClient.invalidateQueries({ queryKey: queryKeys.customerStatementRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.supplierStatementRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.salesInvoiceDetailRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.invoicePreviewRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.salesPipeline }),
    queryClient.invalidateQueries({ queryKey: queryKeys.priceLists }),
    queryClient.invalidateQueries({ queryKey: queryKeys.purchases }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accountingRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.shelfWarranty }),
    queryClient.invalidateQueries({ queryKey: queryKeys.returnableLines }),
    queryClient.invalidateQueries({ queryKey: queryKeys.warehousesOverview }),
    queryClient.invalidateQueries({ queryKey: queryKeys.taxOverview }),
    queryClient.invalidateQueries({ queryKey: queryKeys.fxOverview }),
    queryClient.invalidateQueries({ queryKey: queryKeys.salesClaims }),
  ]);
}
