import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Container, ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { useLabelsPage } from './warehouses.queries';

export interface BarcodeLabelsPanelProps {
  header: ReactNode;
  picker: ReactNode;
  currencyPrefix: string;
}

const LABELS_PAGE_SIZE = 24;

export function BarcodeLabelsPanel({ header, picker, currencyPrefix }: BarcodeLabelsPanelProps) {
  const { t } = useTranslation('inventory');
  const list = useUrlPagedList('l', LABELS_PAGE_SIZE);
  const query = useLabelsPage(list.params);
  const labels = query.data?.labels ?? [];
  const total = query.data?.totalLabels ?? 0;

  return (
    <Container>
      {header}
      {picker}
      <ContainerSection className="flex flex-wrap items-center justify-between gap-2">
        <ListSearchInput value={list.search} onChange={list.setSearch} />
        {query.data && (
          <span className="font-mono-num text-sm text-ui-fg-subtle">
            {t('warehouses.barcodes.totals', { count: total, units: query.data.totalUnits })}
          </span>
        )}
      </ContainerSection>
      <ContainerSection className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {labels.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm text-ui-fg-muted">{t('warehouses.barcodes.empty')}</p>
        )}
        {labels.map((lbl) => (
          <div key={lbl.lotId} className="min-w-0 rounded-lg border border-dashed border-ui-border-strong bg-ui-bg-component p-3.5 text-sm">
            <div className="flex items-center justify-between gap-2 font-mono-num">
              <span className="truncate font-medium text-ui-fg-base">{lbl.productCode}</span>
              <span className="shrink-0 font-medium text-emerald-700 dark:text-emerald-400">{formatDisplayCurrency(lbl.salePrice, currencyPrefix)}</span>
            </div>
            <p title={lbl.productName} className="mt-1 truncate text-ui-fg-base">{lbl.productName}</p>
            <p className="mt-1 truncate text-xs text-ui-fg-subtle">
              {t('warehouses.barcodes.batch', {
                lot: [lbl.lotCode, lbl.serialNumber].filter(Boolean).join(' · '), warehouse: lbl.warehouseName, count: lbl.qtyRemaining,
              })}
            </p>
          </div>
        ))}
      </ContainerSection>
      <PaginationBar flush page={list.page} pageSize={LABELS_PAGE_SIZE} total={total} onPageChange={list.setPage} />
    </Container>
  );
}
