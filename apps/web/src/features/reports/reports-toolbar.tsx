import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { Button } from '../../components/ui/button';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { useReportLabels } from './report-labels';

export interface ReportsToolbarProps {
  activeTab: string;
  favouriteCount: number;
  searchQuery: string;
  onChangeTab: (tab: string) => void;
  onChangeSearch: (query: string) => void;
}

const TABS: Array<{ id: string; labelKey: ParseKeys<'reports'> }> = [
  { id: 'general', labelKey: 'toolbar.general' },
  { id: 'favourites', labelKey: 'toolbar.favourites' },
  { id: 'analytical', labelKey: 'toolbar.analytical' },
];

const TAB_CLASSES = 'inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-medium text-ui-fg-subtle outline-none transition-[background-color,box-shadow,color] hover:text-ui-fg-base focus-visible:shadow-borders-focus aria-pressed:bg-ui-bg-base aria-pressed:text-ui-fg-base aria-pressed:shadow-elevation-card-rest';

export function ReportsToolbar({ activeTab, favouriteCount, searchQuery, onChangeTab, onChangeSearch }: ReportsToolbarProps) {
  const { t } = useTranslation('reports');

  function changeSearch(next: string) {
    onChangeSearch(next);

    if (next.trim() && activeTab === 'favourites') {
      onChangeTab('general');
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="-mx-4 -my-1 flex items-center gap-1 overflow-x-auto px-4 py-1 sm:mx-0 sm:overflow-visible sm:px-0">
        {TABS.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={activeTab === tab.id} onClick={() => onChangeTab(tab.id)} className={TAB_CLASSES}>
            {tab.id === 'favourites' && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-500" />}
            <span>{tab.id === 'favourites' ? t(tab.labelKey, { count: favouriteCount }) : t(tab.labelKey)}</span>
          </button>
        ))}
      </div>

      <div className="w-full sm:w-80">
        <ListSearchInput value={searchQuery} onChange={changeSearch} placeholder={t('toolbar.searchPlaceholder')} />
      </div>
    </div>
  );
}

export interface ReportsCategoryFilterProps {
  categories: string[];
  selected: string;
  onSelect: (category: string) => void;
}

export function ReportsCategoryFilter({ categories, selected, onSelect }: ReportsCategoryFilterProps) {
  const { t } = useTranslation('common');
  const labels = useReportLabels();

  return (
    <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {categories.map((category) => (
        <Button key={category} size="xs" aria-pressed={selected === category} variant={selected === category ? 'dark' : 'outline'} onClick={() => onSelect(category)}>
          {category === 'all' ? t('choices.all') : labels.categoryLabel(category)}
        </Button>
      ))}
    </div>
  );
}
