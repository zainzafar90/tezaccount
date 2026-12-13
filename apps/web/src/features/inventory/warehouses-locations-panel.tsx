import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import type { WarehouseLocationDto } from './warehouses.api';
import { useWarehousesPage } from './warehouses.queries';

export interface WarehousesLocationsPanelProps {
  header: ReactNode;
  tools: ReactNode;
  isUpdating: boolean;
  onSetDefault: (id: string) => void;
  onToggleStatus: (id: string, status: string) => void;
}

const LOCATIONS_PAGE_SIZE = 12;

export function WarehousesLocationsPanel({ header, tools, isUpdating, onSetDefault, onToggleStatus }: WarehousesLocationsPanelProps) {
  const { t } = useTranslation('inventory');
  const list = useUrlPagedList('w', LOCATIONS_PAGE_SIZE);
  const query = useWarehousesPage(list.params);
  const warehouses = query.data?.warehouses ?? [];
  const total = query.data?.totalWarehouses ?? 0;

  function actionGroups(wh: WarehouseLocationDto) {
    const editable = !wh.isDefault && wh.warehouseType !== 'quarantine_claim';

    return [
      [editable && wh.status === 'active' && {
        label: t('warehouses.locations.setDefault'), disabled: isUpdating, onClick: () => onSetDefault(wh.id),
      }],
      [editable && {
        label: wh.status === 'active' ? t('warehouses.locations.archive') : t('warehouses.locations.activate'),
        disabled: isUpdating,
        onClick: () => onToggleStatus(wh.id, wh.status),
      }],
    ];
  }

  return (
    <Container>
      {header}
      <ContainerSection className="flex flex-wrap items-center gap-2">
        <ListSearchInput value={list.search} onChange={list.setSearch} />
        {tools}
        {query.data && (
          <span className="font-mono-num text-sm text-ui-fg-subtle sm:ms-auto">
            {t('warehouses.locations.totalOnHand', { units: query.data.totalUnitsOnHand, count: total })}
          </span>
        )}
      </ContainerSection>
      <ContainerSection className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {warehouses.map((wh) => (
          <article key={wh.id} aria-label={wh.name} className="rounded-lg bg-ui-bg-component p-4 shadow-borders-base">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono-num text-sm text-ui-fg-subtle">{wh.code}</span>
                <p title={wh.name} className="mt-0.5 truncate text-sm font-medium text-ui-fg-base">{wh.name}</p>
              </div>
              <RowActionMenu groups={actionGroups(wh)} />
            </div>
            <p className="mt-3 font-mono-num text-lg font-medium text-ui-fg-base">
              {wh.totalUnitsOnHand} <span className="text-sm font-normal text-ui-fg-subtle">{t('warehouses.locations.units')}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={wh.warehouseType} />
              {wh.status !== 'active' && <StatusBadge status={wh.status} />}
              {wh.isDefault && <Badge color="emerald">{t('warehouses.locations.default')}</Badge>}
            </div>
          </article>
        ))}
      </ContainerSection>
      <PaginationBar flush page={list.page} pageSize={LOCATIONS_PAGE_SIZE} total={total} onPageChange={list.setPage} />
    </Container>
  );
}
