import { Archive, Check, ChevronDown, ChevronRight, FolderPlus, Pencil, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { MAX_CATEGORY_DEPTH, type UpdateCategoryInput } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Input } from '../../components/ui/input';
import { Select, type SelectOption } from '../../components/ui/select';
import { StatusBadge } from '../../components/ui/status-badge';
import { useUpdateCategoryMutation } from './masters.queries';
import type { CategoryMasterDto } from './masters.types';

export interface CategoriesTableRowProps {
  category: CategoryMasterDto;
  isExpanded: boolean;
  isEditing: boolean;
  editName: string;
  editParentId: string;
  onEditNameChange: (name: string) => void;
  onEditParentIdChange: (parentId: string) => void;
  parentOptions: SelectOption[];
  isBusy: boolean;
  onBusyChange: (busy: boolean) => void;
  onToggleExpand: () => void;
  onAddSubcategory: () => void;
  onStartEdit: () => void;
  onEndEdit: () => void;
  onFilterByCategory?: (categoryId: string) => void;
  onCategoryArchived?: (categoryId: string) => void;
}

interface CategoryEditFormProps {
  name: string;
  parentId: string;
  onNameChange: (name: string) => void;
  onParentIdChange: (parentId: string) => void;
  parentOptions: SelectOption[];
  isBusy: boolean;
  onSave: (name: string, parentId: string | null) => void;
  onCancel: () => void;
}

function CategoryEditForm({ name, parentId, onNameChange, onParentIdChange, parentOptions, isBusy, onSave, onCancel }: CategoryEditFormProps) {
  const { t } = useTranslation(['masters', 'common']);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Input
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSave(name, parentId || null);
          } else if (e.key === 'Escape') {
            onCancel();
          }
        }}
        className="h-8 min-w-[140px] flex-1 text-xs"
        autoFocus
      />
      <div className="w-44">
        <Select compact searchable ariaLabel={t('masters:categories.parentLabel')} value={parentId} options={parentOptions} onChange={onParentIdChange} />
      </div>
      <Button
        size="xs" variant="primary" disabled={isBusy || name.trim().length < 2} aria-label={t('common:actions.save')}
        onClick={() => onSave(name, parentId || null)}
      >
        <Check className="size-3.5" />
      </Button>
      <Button size="xs" variant="ghost" disabled={isBusy} aria-label={t('common:actions.cancel')} onClick={onCancel}>
        <X className="size-3.5" />
      </Button>
    </div>
  );
}

export function CategoriesTableRow({
  category, isExpanded, isEditing, editName, editParentId, onEditNameChange, onEditParentIdChange,
  parentOptions, isBusy, onBusyChange, onToggleExpand, onAddSubcategory, onStartEdit, onEndEdit,
  onFilterByCategory, onCategoryArchived,
}: CategoriesTableRowProps) {
  const { t } = useTranslation(['masters', 'common']);
  const updateMut = useUpdateCategoryMutation();
  const isActive = category.status === 'active';
  const depth = category.depth ?? 0;
  const totalCount = category.subtreeProductCount ?? category.productCount ?? 0;
  const countLabel = t('masters:categories.productsCount', { count: totalCount });

  async function runUpdate(payload: UpdateCategoryInput, onDone: () => void) {
    onBusyChange(true);

    try {
      await updateMut.mutateAsync({ id: category.id, payload });
      onDone();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      onBusyChange(false);
    }
  }

  function handleSave(name: string, parentId: string | null) {
    const trimmed = name.trim();

    if (trimmed.length < 2) {
      return;
    }

    if (trimmed === category.name && parentId === (category.parentId ?? null)) {
      onEndEdit();

      return;
    }

    void runUpdate({ name: trimmed, parentId }, () => {
      onEndEdit();
      toast.success(t('masters:categories.renamed', { name: trimmed }));
    });
  }

  function handleToggle() {
    const next = isActive ? 'inactive' : 'active';

    void runUpdate({ status: next }, () => {
      if (next === 'inactive') {
        onCategoryArchived?.(category.id);
      }

      toast.success(t('masters:categories.marked', { name: category.name, status: t(`common:status.${next}`) }));
    });
  }

  return (
    <li className="flex flex-col gap-2.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1" style={{ paddingInlineStart: `${Math.min(depth, 6) * 18}px` }}>
        {isEditing ? (
          <CategoryEditForm
            name={editName} parentId={editParentId} onNameChange={onEditNameChange} onParentIdChange={onEditParentIdChange}
            parentOptions={parentOptions} isBusy={isBusy} onSave={handleSave} onCancel={onEndEdit}
          />
        ) : (
          <div className="flex items-center gap-1.5">
            {category.hasChildren ? (
              <button
                type="button"
                aria-label={isExpanded ? t('masters:categories.collapse') : t('masters:categories.expand')}
                onClick={onToggleExpand}
                className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-ui-fg-muted hover:bg-ui-bg-base-hover hover:text-ui-fg-base"
              >
                {isExpanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5 rtl:rotate-180" />}
              </button>
            ) : (
              <span className="inline-block size-5 shrink-0" />
            )}
            <span className={cn('truncate text-sm font-medium text-ui-fg-base', !isActive && 'text-ui-fg-muted line-through')}>
              {category.name}
            </span>
            <StatusBadge status={category.status} />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 sm:justify-end">
        {onFilterByCategory && isActive && totalCount > 0 ? (
          <button
            type="button"
            onClick={() => onFilterByCategory(category.id)}
            className="cursor-pointer font-mono-num text-xs font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400"
          >
            {countLabel}
          </button>
        ) : (
          <span className="font-mono-num text-xs text-ui-fg-muted">{countLabel}</span>
        )}

        <div className="inline-flex items-center gap-1">
          {!isEditing && isActive && depth < MAX_CATEGORY_DEPTH && (
            <Button size="xs" variant="ghost" disabled={isBusy} title={t('masters:categories.addSub')} onClick={onAddSubcategory}>
              <FolderPlus className="size-3" /> {t('masters:categories.subShort')}
            </Button>
          )}
          {!isEditing && (
            <Button size="xs" variant="outline" disabled={isBusy} onClick={onStartEdit}>
              <Pencil className="size-3" /> {t('common:actions.edit')}
            </Button>
          )}
          <Button size="xs" variant="ghost" disabled={isBusy} onClick={handleToggle}>
            {isActive ? <Archive className="size-3" /> : <RotateCcw className="size-3" />}
            {' '}{isActive ? t('masters:table.archive') : t('masters:table.activate')}
          </Button>
        </div>
      </div>
    </li>
  );
}
