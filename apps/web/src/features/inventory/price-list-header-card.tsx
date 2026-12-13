import { useState, type FormEvent } from 'react';
import { Archive, Check, Pencil, RotateCcw, Star, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { StatusBadge } from '../../components/ui/status-badge';
import type { PriceListDto } from './price-lists.api';
import { useUpdatePriceListMutation } from './price-lists.queries';

export interface PriceListHeaderCardProps {
  active: PriceListDto;
}

export function PriceListHeaderCard({ active }: PriceListHeaderCardProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const updateMut = useUpdatePriceListMutation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');

  const editing = editingId === active.id;
  const isActive = active.status === 'active';

  function openEdit() {
    setNameDraft(active.name);
    setDescDraft(active.description ?? '');
    setEditingId(active.id);
  }

  async function applyUpdate(payload: {
    name?: string;
    description?: string | null;
    isDefault?: boolean;
    status?: 'active' | 'inactive';
  }) {
    try {
      await updateMut.mutateAsync({ id: active.id, payload });
      toast.success(t('priceLists.toast.updated'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleSaveMeta(e: FormEvent) {
    e.preventDefault();

    if (nameDraft.trim().length < 2) {
      return;
    }

    await applyUpdate({ name: nameDraft.trim(), description: descDraft.trim() || null });
    setEditingId(null);
  }

  if (editing) {
    return (
      <Container>
        <form onSubmit={(e) => void handleSaveMeta(e)} className="space-y-3 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={t('priceLists.create.name')}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              required
            />
            <Input
              label={t('priceLists.create.description')}
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditingId(null)}>
              <X className="size-4" /> {t('common:actions.cancel')}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={updateMut.isPending}>
              <Check className="size-4" /> {t('common:actions.save')}
            </Button>
          </div>
        </form>
      </Container>
    );
  }

  return (
    <Container>
      <ContainerHeader
        title={active.name}
        subtitle={active.description || undefined}
        badge={(
          <>
            {active.isDefault && <Badge color="emerald">{t('priceLists.actions.defaultBadge')}</Badge>}
            <StatusBadge status={active.status} />
          </>
        )}
        actions={(
          <>
            <Button type="button" size="sm" variant="outline" onClick={openEdit} disabled={updateMut.isPending}>
              <Pencil className="size-4" /> {t('priceLists.actions.rename')}
            </Button>
            {isActive && (
              <Button
                type="button"
                size="sm"
                variant={active.isDefault ? 'dark' : 'outline'}
                disabled={updateMut.isPending}
                onClick={() => void applyUpdate({ isDefault: !active.isDefault })}
              >
                <Star className="size-4" />
                {active.isDefault ? t('priceLists.actions.clearDefault') : t('priceLists.actions.setDefault')}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={updateMut.isPending}
              onClick={() => void applyUpdate({ status: isActive ? 'inactive' : 'active' })}
            >
              {isActive ? <Archive className="size-4" /> : <RotateCcw className="size-4" />}
              {isActive ? t('priceLists.actions.archive') : t('priceLists.actions.activate')}
            </Button>
          </>
        )}
      />
    </Container>
  );
}
