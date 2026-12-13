import { useEffect, useState } from 'react';
import { History, Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useUrlParam } from '../../app/url-state';
import { StockHistoryPanel } from './stock-history-panel';
import { ShopifyStockDialog } from './shopify-stock-dialog';
import { useShopifyStockAccess } from './use-shopify-stock-access';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { BarcodeTemplatePicker } from './barcode-template-picker';
import { BarcodeLabelsPanel } from './barcode-labels-panel';
import { InventoryExtrasPanels } from './inventory-extras-panels';
import { StockAdjustmentDrawer, type InventoryExtraDrawerKind } from './stock-adjustment-drawer';
import { StockTransferDrawer } from './stock-transfer-drawer';
import { WarehouseActionDrawer, type WarehouseDrawerKind } from './warehouse-action-drawer';
import { WarehousesPageHeader, type WarehousesViewTab } from './warehouses-page-header';
import { TransfersTable } from './transfers-table';
import { WarehousesLocationsPanel } from './warehouses-locations-panel';
import { useLabelsPage, useStockAdjustments, useWarehouseMutations, useWarehousesOverview } from './warehouses.queries';
import { apiErrorMessage } from '../../app/api-error-message';

export interface WarehousesPageProps {
  initialTab?: WarehousesViewTab;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

const COUNT_ONLY = { limit: 1, offset: 0 };

export function WarehousesPage({
  initialTab = 'warehouses',
  initialAction,
  actionSeq,
  onConsumeAction,
}: WarehousesPageProps) {
  const [history, setHistory] = useUrlParam('stockHistory', '');
  const [comparison, setComparison] = useUrlParam('shopifyStock', '');
  const canCompare = useShopifyStockAccess();
  const [tab, setTab] = useState<WarehousesViewTab>(initialTab);
  const [isTransferOpen, setTransferOpen] = useState(false);
  const [drawerKind, setDrawerKind] = useState<WarehouseDrawerKind | null>(null);
  const [extraKind, setExtraKind] = useState<InventoryExtraDrawerKind | null>(null);
  const [barcodeTemplate, setBarcodeTemplate] = useUrlParam('barcodeTemplate', '');
  const settings = useSmartSettings(tab === 'barcodes');
  const session = useSessionQuery().data;
  const templates = settings.data?.preferences.barcodeTemplates ?? [];
  const canEdit = hasSessionPermission(session, 'org_profile', 'modify') && hasSessionPermission(session, 'barcode_labels', 'view');
  const canPrint = hasSessionPermission(session, 'barcode_labels', 'print') && (!barcodeTemplate || templates.some(row => row.id === barcodeTemplate));
  const [labelsPdfOpen, setLabelsPdfOpen] = useState(false);
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('inventory');
  const query = useWarehousesOverview();
  const adjCount = useStockAdjustments(COUNT_ONLY);
  const labelCount = useLabelsPage(COUNT_ONLY);
  const labelTotal = labelCount.data?.totalLabels ?? 0;
  const { updateWarehouse } = useWarehouseMutations();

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

  async function handleSetDefault(id: string) {
    try {
      await updateWarehouse.mutateAsync({ id, payload: { isDefault: true } });
      toast.success(t('warehouses.toast.defaultUpdated'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleToggleWarehouse(id: string, status: string) {
    const next = status === 'active' ? 'inactive' : 'active';

    try {
      await updateWarehouse.mutateAsync({ id, payload: { status: next } });
      toast.success(next === 'active' ? t('warehouses.toast.markedActive') : t('warehouses.toast.markedInactive'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  function handlePrimaryAction() {
    if (tab === 'adjustments') {
      setExtraKind('adjustment');
    } else if (tab === 'barcodes') {
      setLabelsPdfOpen(true);
    } else {
      setTransferOpen(true);
    }
  }

  const header = (
    <WarehousesPageHeader
      tab={tab}
      subtitle={t('warehouses.summary', {
        locations: t('warehouses.locationCount', { count: data.warehouses.length }),
        adjustments: t('warehouses.adjustmentCount', { count: adjCount.data?.totalAdjustments ?? 0 }),
        labels: t('warehouses.labelCount', { count: labelTotal }),
      })}
      primaryDisabled={tab === 'barcodes' && (!canPrint || labelTotal === 0)}
      onPrimary={handlePrimaryAction}
      onTransfer={() => setTransferOpen(true)}
      onExtra={setExtraKind}
      onDrawer={setDrawerKind}
    />
  );
  const locationTools = (
    <>
      <Button size="sm" variant="outline" aria-expanded={history === '1'} onClick={() => setHistory(history === '1' ? '' : '1')}>
        <History className="size-4" /> {t('history.title')}
      </Button>
      {canCompare && (
        <Button size="sm" aria-haspopup="dialog" onClick={() => setComparison('1')}>
          <Store className="size-4" /> {t('shopify.title')}
        </Button>
      )}
    </>
  );
  const barcodePicker = (
    <>
      {settings.data && (
        <BarcodeTemplatePicker templates={templates} selected={barcodeTemplate} onSelect={setBarcodeTemplate}
          canEdit={canEdit && Boolean(settings.data) && !settings.isPlaceholderData} />
      )}
      {settings.isError && (
        <ContainerSection>
          <QueryErrorState title={t('barcodeTemplate.loadFailed')} error={settings.error} onRetry={() => void settings.refetch()} />
        </ContainerSection>
      )}
    </>
  );

  return (
    <div className="space-y-3">
      {tab === 'warehouses' && (
        <WarehousesLocationsPanel
          header={header}
          tools={locationTools}
          isUpdating={updateWarehouse.isPending}
          onSetDefault={(id) => void handleSetDefault(id)}
          onToggleStatus={(id, status) => void handleToggleWarehouse(id, status)}
        />
      )}
      {tab === 'warehouses' && canCompare && comparison === '1' && (
        <ShopifyStockDialog warehouses={data.warehouses} onClose={() => setComparison('')} />
      )}
      {tab === 'warehouses' && history === '1' && <StockHistoryPanel warehouses={data.warehouses} />}
      {tab === 'warehouses' && <TransfersTable currencyPrefix={currencyPrefix} />}

      {tab === 'adjustments' && (
        <InventoryExtrasPanels header={header} productUoms={data.productUoms} currencyPrefix={currencyPrefix} />
      )}

      {tab === 'barcodes' && <BarcodeLabelsPanel header={header} picker={barcodePicker} currencyPrefix={currencyPrefix} />}

      {isTransferOpen && <StockTransferDrawer isOpen onClose={() => setTransferOpen(false)} />}
      <WarehouseActionDrawer kind={drawerKind} onClose={() => setDrawerKind(null)} />
      {extraKind && <StockAdjustmentDrawer key={extraKind} kind={extraKind} data={data} onClose={() => setExtraKind(null)} />}
      <VoucherPdfModal
        isOpen={labelsPdfOpen}
        title={t('warehouses.barcodes.pdfTitle')}
        basePdfUrl={'/api/inventory/labels/pdf' + (barcodeTemplate ? '?barcodeTemplate=' + encodeURIComponent(barcodeTemplate) : '')}
        filename="shelf-labels"
        supportsThermal={false}
        onClose={() => setLabelsPdfOpen(false)}
      />
    </div>
  );
}
