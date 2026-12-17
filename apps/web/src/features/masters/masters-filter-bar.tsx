import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { StockFilterValue } from '../../app/nav-items';
import { useUrlListParam } from '../../app/url-list-param';
import { useUrlParam } from '../../app/url-state';
import { DirectoryStatus, SegmentedButtons, type useDirectoryFilters } from './directory-filters';
import { Input } from '../../components/ui/input';
import { MultiSelect } from '../../components/ui/multi-select';
import { categoryOptionLabel, orderedCategoriesOf } from './category-options';
import { MASTER_TABS, STOCK_FILTER_OPTIONS } from './masters-directory-rows';
import { useProductBrands } from './masters.queries';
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
  const [brandIds, setBrandIds] = useUrlListParam('brandIds', 'brandId', { onReset: resetPage });
  const [familyId, setFamily] = useUrlParam('familyId', '');
  const [categoryIds, setCategoryIds] = useUrlListParam('categoryIds', 'categoryId', { onReset: resetPage });
  const [businessUnitIds, setBusinessUnitIds] = useUrlListParam('businessUnitIds', 'businessUnitId', { onReset: resetPage });
  const stockFilter = STOCK_FILTER_OPTIONS.find((opt) => opt.id === rawStock)?.id ?? initialStockFilter ?? 'all';

  function setStockFilter(value: string) {
    setStock(value);
    resetPage();
  }

  function setBrandId(value: string) {
    setBrandIds(value ? [value] : []);
  }

  function setCategoryId(value: string) {
    setCategoryIds(value ? [value] : []);
  }

  function setFamilyId(value: string) {
    setFamily(value);
    resetPage();
  }

  function clear() {
    setBusinessUnitIds([]);
    setBrandIds([]);
    setFamily('');
    setCategoryIds([]);
    setStock('all');
  }

  return {
    stockFilter, brandIds, brandId: brandIds[0] ?? '', familyId, categoryIds, businessUnitIds, clear,
    setStockFilter, setBrandIds, setBrandId, setFamilyId, setCategoryIds, setCategoryId, setBusinessUnitIds,
  };
}

export function MastersFilterBar({ showTabs, visibleTabs, activeTab, filters, product, categories, businessUnits, onTabChange }: MastersFilterBarProps) {
  const { t } = useTranslation('masters');
  const isProducts = activeTab === 'products';
  const brandsQuery = useProductBrands(isProducts);
  const activeCategories = orderedCategoriesOf(categories).filter((c) => c.status === 'active');
  const activeBrands = (brandsQuery.data?.brands ?? []).filter((b) => b.status === 'active');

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
          <MultiSelect
            compact searchable ariaLabel={t('page.unitFilterAria')} allLabel={t('page.allUnits')}
            clearLabel={t('page.allUnits')} countLabel={(count) => t('page.unitsCount', { count })}
            value={product.businessUnitIds} className="w-full sm:w-48" onChange={product.setBusinessUnitIds}
            options={businessUnits.map((unit) => ({ value: unit.id, label: unit.code + ' · ' + unit.name }))}
          />
        )}
        {isProducts && activeCategories.length > 0 && (
          <MultiSelect
            compact searchable ariaLabel={t('page.categoryFilterAria')} allLabel={t('page.allCategories')}
            clearLabel={t('page.allCategories')} searchPlaceholder={t('categories.searchPlaceholder')}
            countLabel={(count) => t('page.categoriesCount', { count })}
            value={product.categoryIds} className="w-full sm:w-48" onChange={product.setCategoryIds}
            options={activeCategories.map((c) => ({ value: c.id, label: categoryOptionLabel(c) }))}
          />
        )}
        {isProducts && activeBrands.length > 0 && (
          <MultiSelect
            compact searchable ariaLabel={t('page.brandFilterAria')} allLabel={t('page.allBrands')}
            clearLabel={t('page.allBrands')} searchPlaceholder={t('brands.search')}
            countLabel={(count) => t('page.brandsCount', { count })}
            value={product.brandIds} className="w-full sm:w-44" onChange={product.setBrandIds}
            options={activeBrands.map((b) => ({ value: b.id, label: b.name }))}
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
