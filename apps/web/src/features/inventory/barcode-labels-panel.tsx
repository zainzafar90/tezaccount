import type { ReactNode } from 'react';
import type { BarcodeTemplate } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { useUrlParam } from '../../app/url-state';
import { Button } from '../../components/ui/button';
import { Container, ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { BarcodeTemplateEditor } from './barcode-template-editor';
import { useLabelsPage } from './warehouses.queries';

interface PickerProps {
  templates: BarcodeTemplate[];
  selected: string;
  canEdit: boolean;
  onSelect: (value: string) => void;
}

const LABELS_PAGE_SIZE = 24;

function BarcodeTemplatePicker({ templates, selected, canEdit, onSelect }: PickerProps) {
  const { t } = useTranslation('inventory');
  const [editor, setEditor] = useUrlParam('barcodeEditor', '');
  const existing = templates.find(row => row.id === selected);
  const options = [
    { value: '', label: t('barcodeTemplate.standard') },
    ...templates.map(row => ({ value: row.id, label: row.name })),
  ];

  return (
    <ContainerSection className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 grow basis-64">
          <Select label={t('barcodeTemplate.choose')} value={selected} options={options} onChange={onSelect} />
        </div>
        {canEdit && existing && <Button size="sm" onClick={() => setEditor('edit')}>{t('barcodeTemplate.edit')}</Button>}
        {canEdit && templates.length < 20 && <Button size="sm" onClick={() => setEditor('1')}>{t('barcodeTemplate.new')}</Button>}
      </div>
      {selected && !existing && <p role="alert" className="text-sm text-ui-fg-error">{t('barcodeTemplate.missing')}</p>}
      <p className="text-sm text-ui-fg-subtle">{t('barcodeTemplate.scope')}</p>
      {canEdit && (editor === '1' || editor === 'edit') && (
        <BarcodeTemplateEditor templates={templates} editingId={editor === 'edit' ? selected : undefined} onClose={id => {
          setEditor('');

          if (id !== undefined) {
            onSelect(id);
          }
        }} />
      )}
    </ContainerSection>
  );
}

export function BarcodeLabelsPanel({ header, currencyPrefix }: { header: ReactNode; currencyPrefix: string }) {
  const { t } = useTranslation('inventory');
  const [barcodeTemplate, setBarcodeTemplate] = useUrlParam('barcodeTemplate', '');
  const settings = useSmartSettings();
  const session = useSessionQuery().data;
  const canEdit = hasSessionPermission(session, 'org_profile', 'modify') && hasSessionPermission(session, 'barcode_labels', 'view');
  const list = useUrlPagedList('l', LABELS_PAGE_SIZE);
  const query = useLabelsPage(list.params);
  const labels = query.data?.labels ?? [];
  const total = query.data?.totalLabels ?? 0;

  return (
    <Container>
      {header}
      {settings.data && (
        <BarcodeTemplatePicker templates={settings.data.preferences.barcodeTemplates ?? []}selected={barcodeTemplate}
          onSelect={setBarcodeTemplate} canEdit={canEdit && !settings.isPlaceholderData} />
      )}
      {settings.isError && (
        <ContainerSection>
          <QueryErrorState title={t('barcodeTemplate.loadFailed')} error={settings.error} onRetry={() => void settings.refetch()} />
        </ContainerSection>
      )}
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
