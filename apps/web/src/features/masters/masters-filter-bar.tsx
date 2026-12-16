import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { StockFilterValue } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { DirectoryStatus, SegmentedButtons, type useDirectoryFilters } from './directory-filters';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { categoryOptionLabel, orderedCategoriesOf } from './category-options';
import { MASTER_TABS, STOCK_FILTER_OPTIONS } from './masters-directory-rows';
import type { BusinessUnitMasterDto, CategoryMasterDto, MasterEntityTab } from './masters.types';

type ProductFilters = ReturnType<typeof useMasterProductFilters>;

export interface MastersFilterBarProps {
  showTabs: boolean;
  visibleTabs: typeof MASTER_TABS;
  activeTab: MasterEntityTab;
  filters: ReturnType<typeof useDirectoryFilters>;
  product: ProductFilters;
  categories: CategoryMasterDto[];
  businessUnits: BusinessUnitMasterDto[];
  onTabChange: (tab: MasterEntityTab) => void;
}

export function useMasterProductFilters(resetPage: () => void, initialStockFilter?: StockFilterValue) {
  const [rawStock, setStock] = useUrlParam('stockFilter', 'all');
  const [brandId, setBrand] = useUrlParam('brandId', '');
  const [familyId, setFamily] = useUrlParam('familyId', '');
  const [categoryId, setCategory] = useUrlParam('categoryId', '');
  const [businessUnitId, setUnit] = useUrlParam('businessUnitId', '');
  const stockFilter = STOCK_FILTER_OPTIONS.find((opt) => opt.id === rawStock)?.id ?? initialStockFilter ?? 'all';

  function paged(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      resetPage();
    };
  }

  function clear() {
    setUnit('');
    setBrand('');
    setFamily('');
    setCategory('');
    setStock('all');
  }

  return {
    stockFilter, brandId, familyId, categoryId, businessUnitId, clear,
    setStockFilter: paged(setStock), setBrandId: paged(setBrand), setFamilyId: paged(setFamily), setCategoryId: paged(setCategory), setBusinessUnitId: paged(setUnit),
  };
}

export function MastersFilterBar({ showTabs, visibleTabs, activeTab, filters, product, categories, businessUnits, onTabChange }: MastersFilterBarProps) {
  const { t } = useTranslation('masters');
  const isProducts = activeTab === 'products';
  const activeCategories = orderedCategoriesOf(categories).filter((c) => c.status === 'active');

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {showTabs && (
          <SegmentedButtons
            label={t('directory')}
            value={activeTab}
            options={visibleTabs.map((tab) => ({ id: tab.id, label: t(tab.labelKey) }))}
            onChange={onTabChange}
          />
        )}
        <DirectoryStatus status={filters.status} onChange={filters.updateStatus} />
        {isProducts && (
          <SegmentedButtons
            label={t('page.stockFilterAria')}
            value={product.stockFilter}
            options={STOCK_FILTER_OPTIONS.map((sf) => ({ id: sf.id, label: t(sf.labelKey) }))}
            onChange={product.setStockFilter}
          />
        )}
        {isProducts && businessUnits.length > 0 && (
          <Select
            compact searchable ariaLabel={t('page.unitFilterAria')} placeholder={t('page.allUnits')}
            value={product.businessUnitId} className="w-full sm:w-48" onChange={product.setBusinessUnitId}
            options={[
              { value: '', label: t('page.allUnits') },
              ...businessUnits.map((unit) => ({ value: unit.id, label: unit.code + ' · ' + unit.name })),
            ]}
          />
        )}
        {isProducts && activeCategories.length > 0 && (
          <Select
            compact searchable ariaLabel={t('page.categoryFilterAria')} placeholder={t('page.allCategories')}
            value={product.categoryId} className="w-full sm:w-48" onChange={product.setCategoryId}
            options={[
              { value: '', label: t('page.allCategories') },
              ...activeCategories.map((c) => ({ value: c.id, label: categoryOptionLabel(c) })),
            ]}
          />
        )}
        {filters.ranges.controls}
      </div>

      <div className="relative w-full sm:ms-auto sm:w-64">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
        <Input
          maxLength={120} placeholder={t('page.searchPlaceholder')} value={filters.list.search}
          onChange={(e) => filters.list.setSearch(e.target.value)} hasLeadingIcon
        />
      </div>
    </div>
  );
}
