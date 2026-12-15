import { useEffect, useState } from 'react';
import { ArrowRightLeft, Boxes, PackagePlus, Printer, SlidersHorizontal, Warehouse } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { ContainerHeader } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { BarcodeLabelsPanel } from './barcode-labels-panel';
import {
  StockAdjustmentDrawer, WarehouseActionDrawer, type InventoryExtraDrawerKind, type WarehouseDrawerKind,
} from './warehouses-drawers';
import { StockAdjustmentsPanel } from './stock-adjustments-panel';
import { StockTransferDrawer } from './stock-transfer-drawer';
import { WarehousesLocationsPanel } from './warehouses-locations-panel';
import { useLabelsPage, useStockAdjustments, useWarehousesOverview } from './warehouses.queries';

export type WarehousesViewTab = 'warehouses' | 'adjustments' | 'barcodes';

export interface WarehousesPageProps {
  initialTab?: WarehousesViewTab;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

const COUNT_ONLY = { limit: 1, offset: 0 };
const VIEW_TITLES: Record<WarehousesViewTab, ParseKeys<'inventory'>> = {
  warehouses: 'warehouses.titles.warehouses',
  adjustments: 'warehouses.titles.adjustments',
  barcodes: 'warehouses.titles.barcodes',
};
const PRIMARY_LABELS: Record<WarehousesViewTab, ParseKeys<'inventory'>> = {
  warehouses: 'warehouses.primary.warehouses',
  adjustments: 'warehouses.primary.adjustments',
  barcodes: 'warehouses.primary.barcodes',
};

export function WarehousesPage({ initialTab = 'warehouses', initialAction, actionSeq, onConsumeAction }: WarehousesPageProps) {
  const [tab, setTab] = useState<WarehousesViewTab>(initialTab);
  const [isTransferOpen, setTransferOpen] = useState(false);
  const [drawerKind, setDrawerKind] = useState<WarehouseDrawerKind | null>(null);
  const [extraKind, setExtraKind] = useState<InventoryExtraDrawerKind | null>(null);
  const [labelsPdfOpen, setLabelsPdfOpen] = useState(false);
  const [barcodeTemplate] = useUrlParam('barcodeTemplate', '');
  const settings = useSmartSettings(tab === 'barcodes');
  const session = useSessionQuery().data;
  const templates = settings.data?.preferences.barcodeTemplates ?? [];
  const canPrint = hasSessionPermission(session, 'barcode_labels', 'print') && (!barcodeTemplate || templates.some(row => row.id === barcodeTemplate));
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['inventory', 'common']);
  const query = useWarehousesOverview();
  const adjCount = useStockAdjustments(COUNT_ONLY);
  const labelCount = useLabelsPage(COUNT_ONLY);
  const labelTotal = labelCount.data?.totalLabels ?? 0;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, actionSeq]);

  useEffect(() => {
    if (initialAction === 'new') {
      setTransferOpen(true);
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('warehouses.loading')} />;
  }

  if (query.isError || !query.data) {
    return <QueryErrorState title={t('warehouses.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data;

  function handlePrimaryAction() {
    if (tab === 'adjustments') {
      setExtraKind('adjustment');
    } else if (tab === 'barcodes') {
      setLabelsPdfOpen(true);
    } else {
      setTransferOpen(true);
    }
  }

  let adjustmentSummary = t('warehouses.adjustmentCountLoading');

  if (adjCount.isError) {
    adjustmentSummary = t('warehouses.adjustmentCountUnavailable');
  } else if (adjCount.data !== undefined) {
    adjustmentSummary = t('warehouses.adjustmentCount', { count: adjCount.data.totalAdjustments });
  }

  const header = (
    <ContainerHeader
      level="h1"
      title={t(VIEW_TITLES[tab])}
      badge={adjCount.isError ? (
        <Button size="xs" variant="outline" onClick={() => void adjCount.refetch()}>
          {t('common:actions.retry')}
        </Button>
      ) : undefined}
      subtitle={t('warehouses.summary', {
        locations: t('warehouses.locationCount', { count: data.warehouses.length }),
        adjustments: adjustmentSummary,
        labels: t('warehouses.labelCount', { count: labelTotal }),
      })}
      actions={(
        <>
          <ActionMenu label={t('warehouses.more')} items={[
            { label: t('warehouses.menu.stockAdjustment'), icon: <SlidersHorizontal />, onClick: () => setExtraKind('adjustment') },
            { label: t('warehouses.menu.transferStock'), icon: <ArrowRightLeft />, onClick: () => setTransferOpen(true) },
            { label: t('warehouses.menu.newWarehouse'), icon: <Warehouse />, onClick: () => setDrawerKind('warehouse') },
            { label: t('warehouses.menu.packSize'), icon: <Boxes />, onClick: () => setExtraKind('product_uom') },
            { label: t('warehouses.menu.addUom'), icon: <PackagePlus />, onClick: () => setDrawerKind('uom') },
          ]} />
          <Button size="sm" variant="primary" onClick={handlePrimaryAction} disabled={tab === 'barcodes' && (!canPrint || labelTotal === 0)}>
            {tab === 'barcodes' ? <Printer className="size-4" /> : <SlidersHorizontal className="size-4" />}
            <span>{t(PRIMARY_LABELS[tab])}</span>
          </Button>
        </>
      )}
    />
  );

  return (
    <div className="space-y-3">
      {tab === 'warehouses' && <WarehousesLocationsPanel header={header} warehouses={data.warehouses} currencyPrefix={currencyPrefix} />}
      {tab === 'adjustments' && <StockAdjustmentsPanel header={header} productUoms={data.productUoms} currencyPrefix={currencyPrefix} />}
      {tab === 'barcodes' && <BarcodeLabelsPanel header={header} currencyPrefix={currencyPrefix} />}

      {isTransferOpen && <StockTransferDrawer isOpen onClose={() => setTransferOpen(false)} />}
      <WarehouseActionDrawer kind={drawerKind} onClose={() => setDrawerKind(null)} />
      {extraKind && <StockAdjustmentDrawer key={extraKind} kind={extraKind} data={data} onClose={() => setExtraKind(null)} />}
      <VoucherPdfModal isOpen={labelsPdfOpen} title={t('warehouses.barcodes.pdfTitle')} filename="shelf-labels" supportsThermal={false}
        basePdfUrl={'/api/inventory/labels/pdf' + (barcodeTemplate ? '?barcodeTemplate=' + encodeURIComponent(barcodeTemplate) : '')}
        onClose={() => setLabelsPdfOpen(false)} />
    </div>
  );
}
