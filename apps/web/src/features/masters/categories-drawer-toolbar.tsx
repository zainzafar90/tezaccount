import type { FormEvent } from 'react';
import { GitBranch, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Input } from '../../components/ui/input';
import { Select, type SelectOption } from '../../components/ui/select';

export type CategoryFilter = 'active' | 'inactive' | 'all';

export interface CategoriesDrawerToolbarProps {
  name: string;
  parentId: string;
  parentOptions: SelectOption[];
  isAdding: boolean;
  filter: CategoryFilter;
  activeCount: number;
  archivedCount: number;
  totalCount: number;
  search: string;
  splitSuggestionCount: number;
  showSplitPreview: boolean;
  onNameChange: (val: string) => void;
  onParentChange: (val: string) => void;
  onAdd: (e: FormEvent) => void;
  onFilterChange: (filter: CategoryFilter) => void;
  onSearchChange: (val: string) => void;
  onToggleSplitPreview: () => void;
}

export function CategoriesDrawerToolbar({
  name,
  parentId,
  parentOptions,
  isAdding,
  filter,
  activeCount,
  archivedCount,
  totalCount,
  search,
  splitSuggestionCount,
  showSplitPreview,
  onNameChange,
  onParentChange,
  onAdd,
  onFilterChange,
  onSearchChange,
  onToggleSplitPreview,
}: CategoriesDrawerToolbarProps) {
  const { t } = useTranslation(['masters', 'common']);
  const filterTabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'active', label: t('masters:categories.filterActive', { count: activeCount }) },
    { id: 'inactive', label: t('masters:categories.filterArchived', { count: archivedCount }) },
    { id: 'all', label: t('masters:categories.filterAll', { count: totalCount }) },
  ];

  return (
    <div className="space-y-3">
      <form onSubmit={onAdd} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={t('masters:categories.placeholder')}
            aria-label={t('masters:categories.placeholder')}
          />
        </div>
        <div className="w-full sm:w-52">
          <Select compact searchable ariaLabel={t('masters:categories.parentLabel')} value={parentId} options={parentOptions} onChange={onParentChange} />
        </div>
        <Button type="submit" size="sm" variant="primary" disabled={isAdding || name.trim().length < 2}>
          <Plus className="size-4" /> {t('common:actions.add')}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-ui-border-base bg-ui-tag-neutral-bg p-0.5">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onFilterChange(tab.id)}
              className={cn(
                'cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-colors',
                filter === tab.id ? 'bg-ui-bg-base text-ui-fg-base shadow-xs' : 'text-ui-fg-muted hover:text-ui-fg-base'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {splitSuggestionCount > 0 && (
            <Button size="xs" variant={showSplitPreview ? 'dark' : 'outline'} onClick={onToggleSplitPreview}>
              <GitBranch className="size-3.5" /> {t('masters:categories.splitFlatButton', { count: splitSuggestionCount })}
            </Button>
          )}
          {totalCount > 5 && (
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('masters:categories.searchPlaceholder')}
              className="w-full sm:w-48"
            />
          )}
        </div>
      </div>
    </div>
  );
}
