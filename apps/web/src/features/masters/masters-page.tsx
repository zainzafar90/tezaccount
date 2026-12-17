import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { Barcode, Plus, Tag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, StockFilterValue } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { useDirectoryFilters, useDirectoryPagePending } from './directory-filters';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { StockTransferDrawer } from '../inventory/stock-transfer-drawer';
import { CategoriesDrawer } from './categories-drawer';
import { MasterCreateDrawer } from './master-create-drawer';
import { buildDirectoryRows, findDirectoryRecord, MASTER_TABS, normalizeMasterTab, type DirectoryRow } from './masters-directory-rows';
import { ProductBrandsButton } from './product-brands-button';
import { ProductFamiliesButton } from './product-families-button';
import { MastersDirectoryTable } from './masters-directory-table';
import { MastersFilterBar, useMasterProductFilters } from './masters-filter-bar';
import { useMastersOverview, useToggleMasterStatusMutation } from './masters.queries';
import type { EditableMasterRecord, MasterEntityTab } from './masters.types';
import { apiErrorMessage } from '../../app/api-error-message';

export interface MastersPageProps {
  lockedTab?: MasterEntityTab;
  initialStockFilter?: StockFilterValue;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
  onBarcodeLabels?: () => void;
}

export function MastersPage({ lockedTab, initialStockFilter, initialAction, actionSeq, onConsumeAction, onBarcodeLabels }: MastersPageProps) {
  const [rawTab, setTabParam] = useUrlParam('master', lockedTab ?? 'customers');
  const activeTab = lockedTab ?? normalizeMasterTab(rawTab);
  const isProducts = activeTab === 'products';
  const filters = useDirectoryFilters(isProducts ? 'products' : 'masters');
  const { list, status: statusFilter, sort } = filters;
  const product = useMasterProductFilters(filters.resetPage, initialStockFilter);
  const { stockFilter, brandIds, brandId, familyId, categoryIds, businessUnitIds } = product;
  const [showCategories, setShowCategories] = useState(false);
  const [transferProductId, setTransferProductId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<EditableMasterRecord | undefined>(undefined);

  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['masters', 'common']);
  const smartQuery = useSmartSettings();
  const showDivisions = smartQuery.data?.modules.divisions ?? true;
  const mastersQuery = useMastersOverview({
    ...filters.params,
    stockFilter: isProducts ? stockFilter : undefined,
    brandIds: isProducts && brandIds.length > 0 ? brandIds : undefined,
    familyId: isProducts && familyId ? familyId : undefined,
    categoryIds: isProducts && categoryIds.length > 0 ? categoryIds : undefined,
    businessUnitIds: isProducts && businessUnitIds.length > 0 && showDivisions ? businessUnitIds : undefined,
    entity: activeTab !== 'units' ? activeTab : undefined,
  });
  const toggleStatus = useToggleMasterStatusMutation();
  const total = activeTab !== 'units' ? mastersQuery.data?.totals?.[activeTab] : undefined;
  const pending = useDirectoryPagePending(list, total, mastersQuery.isPlaceholderData);

  useEffect(() => {
    if (initialAction === 'new') {
      setEditRecord(undefined);
      setIsDrawerOpen(true);
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  if (mastersQuery.isPending && !mastersQuery.data) {
    return <PageSkeleton variant="table" label={t('masters:page.loading')} />;
  }

  if (mastersQuery.isError || !mastersQuery.data) {
    return <QueryErrorState title={t('masters:page.loadFailed')} error={mastersQuery.error} onRetry={() => void mastersQuery.refetch()} />;
  }

  const data = mastersQuery.data;
  const visibleTabs = MASTER_TABS.filter((tab) => tab.id !== 'units' || showDivisions);
  const rows = buildDirectoryRows({
    data, activeTab, stockFilter: 'all', statusFilter, search: activeTab === 'units' ? list.search : '', currencyPrefix, t,
  });
  const tabTotal = activeTab === 'units' ? rows.length : (data.totals?.[activeTab] ?? rows.length);
  const activeCategoryCount = (data.categories ?? []).filter((c) => c.status === 'active').length;

  async function handleToggle(row: DirectoryRow) {
    const next = row.status === 'active' ? 'inactive' : 'active';

    try {
      await toggleStatus.mutateAsync({ entity: row.entity, id: row.id, status: next });
      toast.success(t('masters:page.marked', { status: t(`common:status.${next}`) }));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  function handleOpenNew() {
    setEditRecord(undefined);
    setIsDrawerOpen(true);
  }

  function handleOpenEdit(row: DirectoryRow) {
    setEditRecord(findDirectoryRecord(data, row));
    setIsDrawerOpen(true);
  }

  function handleTabChange(nextTab: MasterEntityTab) {
    setTabParam(nextTab);
    filters.clearSort();
    filters.ranges.clear();
    product.clear();
  }

  return (
    <>
      <Container>
        <ContainerHeader
          level="h1" title={lockedTab ? t(`masters:tabs.${lockedTab}`) : t('masters:directory')}
          subtitle={t('masters:page.recordCount', { count: tabTotal })}
          actions={(
            <>
              {isProducts && <ProductBrandsButton filter={brandId} selectedCount={brandIds.length} onFilter={product.setBrandId} />}
              {isProducts && <ProductFamiliesButton data={data} filter={familyId} onFilter={product.setFamilyId} />}
              {isProducts && onBarcodeLabels && (
                <Button size="sm" variant="outline" onClick={onBarcodeLabels}>
                  <Barcode className="size-4" /> {t('masters:page.barcodeLabels')}
                </Button>
              )}
              {isProducts && (
                <Button size="sm" variant={showCategories ? 'dark' : 'outline'} onClick={() => setShowCategories((v) => !v)}>
                  <Tag className="size-4" /> {t('masters:page.categoriesButton', { count: activeCategoryCount })}
                </Button>
              )}
              <Button size="sm" variant="primary" disabled={review} onClick={handleOpenNew}>
                <Plus className="size-4" />
                <span>{t(`masters:addButton.${activeTab}`)}</span>
              </Button>
            </>
          )}
        />

        <ContainerSection>
          <MastersFilterBar
            showTabs={!lockedTab} visibleTabs={visibleTabs} activeTab={activeTab} filters={filters} product={product}
            categories={data.categories ?? []} businessUnits={showDivisions ? data.businessUnits : []} onTabChange={handleTabChange}
          />
        </ContainerSection>

        <MastersDirectoryTable
          rows={pending ? [] : rows} pending={pending} isProducts={isProducts} sortable={activeTab !== 'units'}
          sortBy={sort.activeSortBy} sortDir={sort.activeSortDir} onSort={sort.onSort} currencyPrefix={currencyPrefix}
          onEdit={handleOpenEdit} onTransfer={(row) => setTransferProductId(row.id)}
          onToggleStatus={(row) => void handleToggle(row)}
        />

        {activeTab !== 'units' && <PaginationBar flush page={list.page} pageSize={list.pageSize} total={tabTotal} onPageChange={list.setPage} />}
      </Container>

      {isProducts && (
        <CategoriesDrawer
          isOpen={showCategories} categories={data.categories ?? []} onClose={() => setShowCategories(false)}
          onFilterByCategory={(id) => {
            product.setCategoryId(id);
            setShowCategories(false);
          }}
          onCategoryArchived={(id) => {
            if (categoryIds.includes(id)) {
              product.setCategoryIds(categoryIds.filter((c) => c !== id));
            }
          }}
        />
      )}

      {transferProductId && <StockTransferDrawer isOpen initialProductId={transferProductId} onClose={() => setTransferProductId(null)} />}

      {isDrawerOpen && (
        <MasterCreateDrawer
          key={`${activeTab}-${editRecord?.id ?? 'new'}-${actionSeq ?? 0}`}
          isOpen entity={activeTab} editRecord={editRecord} data={data} onClose={() => setIsDrawerOpen(false)}
        />
      )}
    </>
  );
}
