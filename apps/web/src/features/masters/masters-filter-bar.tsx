import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { StockFilterValue } from '../../app/nav-items';
import { DirectoryStatus, SegmentedButtons } from './directory-filters';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { MasterEntityTab } from './master-create-drawer';
import { categoryOptionLabel, orderedCategoriesOf } from './category-options';
import {
  MASTER_TABS,
  STOCK_FILTER_OPTIONS,
  type MasterStatusFilter,
} from './masters-directory-rows';
import type { BusinessUnitMasterDto, CategoryMasterDto } from './masters.types';

export interface MastersFilterBarProps {
  showTabs: boolean;
  visibleTabs: typeof MASTER_TABS;
  activeTab: MasterEntityTab;
  isProducts: boolean;
  statusFilter: MasterStatusFilter;
  stockFilter: StockFilterValue;
  categoryId: string;
  categories: CategoryMasterDto[];
  businessUnits: BusinessUnitMasterDto[];
  businessUnitId: string;
  onUnitChange: (value: string) => void;
  search: string;
  rangeControls?: ReactNode;
  onTabChange: (tab: MasterEntityTab) => void;
  onStatusFilterChange: (status: MasterStatusFilter) => void;
  onStockFilterChange: (filter: StockFilterValue) => void;
  onCategoryChange: (categoryId: string) => void;
  onSearchChange: (value: string) => void;
}

export function MastersFilterBar({
  showTabs,
  visibleTabs,
  activeTab,
  isProducts,
  statusFilter,
  stockFilter,
  categoryId,
  categories,
  businessUnits,
  businessUnitId,
  onUnitChange,
  search,
  rangeControls,
  onTabChange,
  onStatusFilterChange,
  onStockFilterChange,
  onCategoryChange,
  onSearchChange,
}: MastersFilterBarProps) {
  const { t } = useTranslation('masters');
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
        <DirectoryStatus status={statusFilter} onChange={onStatusFilterChange} />
        {isProducts && (
          <SegmentedButtons
            label={t('page.stockFilterAria')}
            value={stockFilter}
            options={STOCK_FILTER_OPTIONS.map((sf) => ({ id: sf.id, label: t(sf.labelKey) }))}
            onChange={onStockFilterChange}
          />
        )}
        {isProducts && businessUnits.length > 0 && (
          <Select
            compact
            searchable
            ariaLabel={t('page.unitFilterAria')}
            placeholder={t('page.allUnits')}
            value={businessUnitId}
            className="w-full sm:w-48"
            options={[
              { value: '', label: t('page.allUnits') },
              ...businessUnits.map((unit) => ({ value: unit.id, label: unit.code + ' · ' + unit.name })),
            ]}
            onChange={onUnitChange}
          />
        )}
        {isProducts && activeCategories.length > 0 && (
          <Select
            compact
            searchable
            ariaLabel={t('page.categoryFilterAria')}
            placeholder={t('page.allCategories')}
            value={categoryId}
            className="w-full sm:w-48"
            options={[
              { value: '', label: t('page.allCategories') },
              ...activeCategories.map((c) => ({ value: c.id, label: categoryOptionLabel(c) })),
            ]}
            onChange={onCategoryChange}
          />
        )}
        {rangeControls}
      </div>

      <div className="relative w-full sm:ms-auto sm:w-64">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
        <Input maxLength={120} placeholder={t('page.searchPlaceholder')} value={search} onChange={(e) => onSearchChange(e.target.value)} hasLeadingIcon />
      </div>
    </div>
  );
}
