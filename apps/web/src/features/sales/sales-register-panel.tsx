import { useTranslation } from 'react-i18next';
import { ContainerSection } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { TableContainer } from '../../components/ui/table-container';
import { useRegisterColumns } from '../views/register-columns';
import type { PrintTemplateKind } from './invoice-print-modal';
import type { useSalesInvoicesDrawers } from './sales-invoices-drawers';
import { SalesInvoicesTable } from './sales-invoices-table';
import { SalesRegisterFilters } from './sales-register-filters';
import type { useSalesRegister } from './sales-register.queries';
import type { useSalesRegisterFilters } from './use-sales-register-filters';

export interface SalesRegisterPanelProps {
  returnsMode: boolean;
  filters: ReturnType<typeof useSalesRegisterFilters>;
  query: ReturnType<typeof useSalesRegister>;
  currencyPrefix: string;
  defaultTpl: PrintTemplateKind;
  drawers: ReturnType<typeof useSalesInvoicesDrawers>;
  onDuplicate: (invoiceId: string) => void;
}

export function SalesRegisterPanel({
  returnsMode, filters, query, currencyPrefix, defaultTpl, drawers, onDuplicate,
}: SalesRegisterPanelProps) {
  const { t } = useTranslation('sales');
  const { sortBy, sortDir, handleSort, page, pageSize, setPage } = filters;
  const columns = useRegisterColumns(returnsMode ? 'sales-returns' : 'sales-invoices', { sortBy, sortDir, onSort: handleSort });

  const rows = query.data?.invoices ?? [];
  const total = query.data?.totalInvoices ?? rows.length;

  return (
    <>
      <ContainerSection className="space-y-3">
        <SalesRegisterFilters filters={filters} trailing={columns.editor} />
        {query.isError && <QueryErrorState title={t('invoices.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}
      </ContainerSection>
      <TableContainer flush>
        <SalesInvoicesTable
          rows={rows}
          columns={columns}
          emptyLabel={query.isPending ? t('invoices.loading') : t('invoices.empty')}
          currencyPrefix={currencyPrefix}
          defaultTpl={defaultTpl}
          onPrint={(id, template, manualStyle) => drawers.setPrint({ id, template, manualStyle })}
          onRecordReceipt={(customerId, invoiceId) => drawers.setReceipt({ customerId, invoiceId })}
          onDuplicate={onDuplicate}
          onQuickReturn={(customerId, invoiceId) => drawers.setQuickReturn({ customerId, invoiceId })}
          onIssueCredit={drawers.setCreditInvoiceId}
          onOffsetCredit={(inv) =>
            drawers.setOffset({
              creditId: inv.id,
              creditNumber: inv.invoiceNumber,
              customerId: inv.customerId,
              customerName: inv.customerName,
              availableCredit: Math.max(0, inv.total - inv.credited),
              defaultDate: inv.invoiceDate,
            })
          }
          onVoid={drawers.setVoidTarget}
        />
      </TableContainer>
      <PaginationBar flush page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
    </>
  );
}
