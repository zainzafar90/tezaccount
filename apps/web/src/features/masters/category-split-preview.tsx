import { useState } from 'react';
import { GitBranch } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { FlatCategorySplitSuggestion } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { ConfirmPopover } from '../../components/ui/confirm-popover';
import { useSplitFlatCategoriesMutation } from './masters.queries';

export interface CategorySplitPreviewProps {
  suggestions: FlatCategorySplitSuggestion[];
  onClose: () => void;
}

export function CategorySplitPreview({ suggestions, onClose }: CategorySplitPreviewProps) {
  const { t } = useTranslation(['masters', 'common']);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(suggestions.map((s) => s.categoryId))
  );
  const splitMut = useSplitFlatCategoriesMutation();

  function toggle(id: string) {
    setSelectedIds((prev) => (prev.has(id) ? new Set([...prev].filter((item) => item !== id)) : new Set([...prev, id])));
  }

  async function handleApply() {
    const chosen = suggestions.filter((s) => selectedIds.has(s.categoryId));

    if (chosen.length === 0) {
      return;
    }

    try {
      const res = await splitMut.mutateAsync({ items: chosen.map((s) => ({ categoryId: s.categoryId, segments: s.segments })) });

      toast.success(t('masters:categories.splitSuccess', { count: res.splitCount }));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-ui-tag-green-border bg-ui-tag-green-bg p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-ui-fg-base">
          <GitBranch className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{t('masters:categories.splitTitle', { count: suggestions.length })}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setSelectedIds(new Set(suggestions.map((s) => s.categoryId)))}
            className="cursor-pointer font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {t('masters:categories.selectAll')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="cursor-pointer font-medium text-ui-fg-muted hover:underline"
          >
            {t('common:actions.clear')}
          </button>
        </div>
      </div>

      <p className="text-xs text-ui-fg-subtle">{t('masters:categories.splitHint')}</p>

      <ul className="max-h-56 divide-y divide-ui-border-base overflow-y-auto rounded-lg border border-ui-border-base bg-ui-bg-base">
        {suggestions.map((s) => (
          <li key={s.categoryId} className="px-3 py-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={selectedIds.has(s.categoryId)} onChange={() => toggle(s.categoryId)} className="size-3.5 accent-emerald-600" />
              <span className="truncate text-ui-fg-muted line-through">{s.originalName}</span>
              <span className="text-ui-fg-muted">→</span>
              <span className="truncate font-medium text-ui-fg-base">{s.previewPath}</span>
            </label>
          </li>
        ))}
      </ul>

      <div className="flex justify-end gap-2">
        <Button size="xs" variant="outline" disabled={splitMut.isPending} onClick={onClose}>
          {t('common:actions.cancel')}
        </Button>
        <ConfirmPopover
          triggerLabel={t('masters:categories.applySplit', { count: selectedIds.size })}
          triggerVariant="primary"
          disabled={splitMut.isPending || selectedIds.size === 0}
          pending={splitMut.isPending}
          title={t('masters:categories.confirmSplitTitle', { count: selectedIds.size })}
          description={t('masters:categories.confirmSplitDesc')}
          confirmLabel={t('masters:categories.applySplit', { count: selectedIds.size })}
          cancelLabel={t('common:actions.cancel')}
          onConfirm={handleApply}
        />
      </div>
    </div>
  );
}
