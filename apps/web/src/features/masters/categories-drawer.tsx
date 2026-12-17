import { useRef, useState, type FormEvent } from 'react';
import { GitBranch, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { MAX_CATEGORY_DEPTH, suggestOctalCategorySplits } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { CategoriesTableRow } from './categories-table-row';
import { categoryOptionLabel, categorySubtreeHeight, isValidCategoryParent, orderedCategoriesOf } from './category-options';
import { CategorySplitPreview } from './category-split-preview';
import { useCreateCategoryMutation } from './masters.queries';
import type { CategoryMasterDto } from './masters.types';

type CategoryFilter = 'active' | 'inactive' | 'all';

export interface CategoriesDrawerProps {
  isOpen: boolean;
  categories: CategoryMasterDto[];
  onClose: () => void;
  onFilterByCategory?: (categoryId: string) => void;
  onCategoryArchived?: (categoryId: string) => void;
}

function withMember(set: ReadonlySet<string>, id: string, isMember: boolean): ReadonlySet<string> {
  const next = new Set(set);

  if (isMember) {
    next.add(id);
  } else {
    next.delete(id);
  }

  return next;
}

export function CategoriesDrawer({ isOpen, categories, onClose, onFilterByCategory, onCategoryArchived }: CategoriesDrawerProps) {
  const { t } = useTranslation(['masters', 'common']);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [filter, setFilter] = useState<CategoryFilter>('active');
  const [search, setSearch] = useState('');
  const [showSplitPreview, setShowSplitPreview] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editParentId, setEditParentId] = useState('');
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const createMut = useCreateCategoryMutation();

  const ordered = orderedCategoriesOf(categories);
  const byId = new Map(ordered.map((c) => [c.id, c]));
  const activeParent = parentId ? byId.get(parentId) : undefined;
  const activeCount = ordered.filter((c) => c.status === 'active').length;
  const splitSuggestions = suggestOctalCategorySplits(ordered);
  const q = search.trim().toLowerCase();
  const topLevel = { value: '', label: t('masters:categories.topLevel') };
  const parentOptionsOf = (keep: (c: CategoryMasterDto) => boolean) => [
    topLevel,
    ...ordered.filter((c) => c.status === 'active' && keep(c)).map((c) => ({ value: c.id, label: categoryOptionLabel(c) })),
  ];
  const filterTabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'active', label: t('masters:categories.filterActive', { count: activeCount }) },
    { id: 'inactive', label: t('masters:categories.filterArchived', { count: ordered.length - activeCount }) },
    { id: 'all', label: t('masters:categories.filterAll', { count: ordered.length }) },
  ];
  const visibleCategories = ordered.filter((cat) => {
    if ((filter === 'active' && cat.status !== 'active') || (filter === 'inactive' && cat.status === 'active')) {
      return false;
    }

    if (q) {
      return cat.name.toLowerCase().includes(q) || categoryOptionLabel(cat).toLowerCase().includes(q);
    }

    const ancestors = (cat.path || `/${cat.id}/`).split('/').filter(Boolean).slice(0, -1);

    return !ancestors.some((aid) => collapsedIds.has(aid));
  });

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();

    if (trimmed.length < 2) {
      return;
    }

    try {
      await createMut.mutateAsync({ name: trimmed, parentId: parentId || null });
      setName('');
      toast.success(t('masters:categories.added', { name: trimmed }));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <SheetDialog isOpen={isOpen} title={t('masters:categories.title', { count: ordered.length })} subtitle={t('masters:categories.subtitle')} size="xl" onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-3">
          <form onSubmit={(e) => void handleAdd(e)} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex-1">
              <Input ref={addInputRef} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('masters:categories.placeholder')} aria-label={t('masters:categories.placeholder')} />
            </div>
            <div className="w-full sm:w-64">
              <Select compact searchable ariaLabel={t('masters:categories.parentLabel')} value={parentId} onChange={setParentId} options={parentOptionsOf((c) => (c.depth ?? 0) < MAX_CATEGORY_DEPTH)} />
            </div>
            <Button type="submit" size="sm" variant="primary" disabled={createMut.isPending || name.trim().length < 2}>
              <Plus className="size-4" /> {t('common:actions.add')}
            </Button>
          </form>

          {activeParent && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-ui-border-base bg-ui-bg-subtle px-3 py-1.5 text-xs text-ui-fg-subtle">
              <span>{t('masters:categories.addingUnder', { parent: categoryOptionLabel(activeParent) })}</span>
              <button type="button" onClick={() => setParentId('')} className="inline-flex cursor-pointer items-center gap-1 font-medium text-ui-fg-base hover:text-ui-fg-interactive">
                <X className="size-3" /> {t('common:actions.clear')}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-ui-border-base bg-ui-tag-neutral-bg p-0.5">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id} type="button" onClick={() => setFilter(tab.id)}
                  className={cn('cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-colors', filter === tab.id ? 'bg-ui-bg-base text-ui-fg-base shadow-xs' : 'text-ui-fg-muted hover:text-ui-fg-base')}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {splitSuggestions.length > 0 && (
                <Button size="xs" variant={showSplitPreview ? 'dark' : 'outline'} onClick={() => setShowSplitPreview((v) => !v)}>
                  <GitBranch className="size-3.5" /> {t('masters:categories.splitFlatButton', { count: splitSuggestions.length })}
                </Button>
              )}
              {ordered.length > 5 && (
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('masters:categories.searchPlaceholder')} className="w-full sm:w-48" />
              )}
            </div>
          </div>
        </div>

        {showSplitPreview && splitSuggestions.length > 0 && (
          <CategorySplitPreview suggestions={splitSuggestions} onClose={() => setShowSplitPreview(false)} />
        )}

        <div className="overflow-hidden rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
          {visibleCategories.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-ui-fg-muted">{filter === 'inactive' ? t('masters:categories.emptyArchived') : t('masters:categories.empty')}</p>
          ) : (
            <ul className="divide-y divide-ui-border-base">
              {visibleCategories.map((cat) => {
                const height = categorySubtreeHeight(cat, ordered);

                return (
                  <CategoriesTableRow
                    key={cat.id} category={cat} isExpanded={!collapsedIds.has(cat.id)} isEditing={editingId === cat.id}
                    editName={editName} editParentId={editParentId} onEditNameChange={setEditName} onEditParentIdChange={setEditParentId}
                    parentOptions={parentOptionsOf((c) => isValidCategoryParent(c, cat, height))}
                    isBusy={busyIds.has(cat.id)} onBusyChange={(busy) => setBusyIds((prev) => withMember(prev, cat.id, busy))}
                    onToggleExpand={() => setCollapsedIds((prev) => withMember(prev, cat.id, !prev.has(cat.id)))}
                    onAddSubcategory={() => {
                      setParentId(cat.id);
                      setCollapsedIds((prev) => withMember(prev, cat.id, false));
                      addInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      addInputRef.current?.focus();
                    }}
                    onStartEdit={() => {
                      setEditingId(cat.id);
                      setEditName(cat.name);
                      setEditParentId(cat.parentId ?? '');
                    }}
                    onEndEdit={() => setEditingId((curr) => (curr === cat.id ? null : curr))}
                    onFilterByCategory={onFilterByCategory} onCategoryArchived={onCategoryArchived}
                  />
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </SheetDialog>
  );
}
