import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { ConfirmPopover } from '../../components/ui/confirm-popover';
import { Input } from '../../components/ui/input';
import { Select, type SelectOption } from '../../components/ui/select';
import type { CategoryMasterDto } from './masters.types';

export interface CategoryEditFormProps {
  category: CategoryMasterDto;
  name: string;
  parentId: string;
  productCount: number;
  onNameChange: (name: string) => void;
  onParentIdChange: (parentId: string) => void;
  parentOptions: SelectOption[];
  isBusy: boolean;
  onSave: (name: string, parentId: string | null) => void;
  onCancel: () => void;
}

export function CategoryEditForm({
  category, name, parentId, productCount, onNameChange, onParentIdChange, parentOptions, isBusy, onSave, onCancel,
}: CategoryEditFormProps) {
  const { t } = useTranslation(['masters', 'common']);
  const parentChanged = (parentId || null) !== (category.parentId ?? null);
  const canSave = !isBusy && name.trim().length >= 2;
  const targetLabel = parentOptions.find((o) => o.value === parentId)?.label ?? t('masters:categories.topLevel');
  const moveDesc = t('masters:categories.confirmMoveDesc', { name: name.trim() || category.name, target: targetLabel, count: productCount });

  return (
    <div className="space-y-2.5 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Input
          label={t('masters:categories.nameLabel')}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !parentChanged && canSave) {
              e.preventDefault();
              onSave(name, parentId || null);
            } else if (e.key === 'Escape') {
              onCancel();
            }
          }}
          autoFocus
        />
        <Select
          compact searchable label={t('masters:categories.parentLabel')} value={parentId} options={parentOptions}
          onChange={onParentIdChange}
        />
      </div>
      {category.hasChildren && (
        <p className="text-[11px] text-ui-fg-muted">{t('masters:categories.childrenExcludeHint')}</p>
      )}
      <div className="flex items-center justify-end gap-1.5">
        <Button type="button" size="xs" variant="outline" disabled={isBusy} onClick={onCancel}>
          {t('common:actions.cancel')}
        </Button>
        {parentChanged ? (
          <ConfirmPopover
            triggerLabel={t('masters:categories.saveMove')}
            triggerIcon={<Check className="size-3.5" />}
            triggerVariant="primary"
            disabled={!canSave}
            title={t('masters:categories.confirmMoveTitle')}
            description={moveDesc}
            confirmLabel={t('masters:categories.confirmMoveAction')}
            cancelLabel={t('common:actions.cancel')}
            pending={isBusy}
            onConfirm={() => onSave(name, parentId || null)}
          />
        ) : (
          <Button type="button" size="xs" variant="primary" disabled={!canSave} onClick={() => onSave(name, parentId || null)}>
            <Check className="size-3.5" /> {t('common:actions.save')}
          </Button>
        )}
      </div>
    </div>
  );
}
