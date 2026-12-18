import { useState, type FormEvent } from 'react';
import { Archive, Check, Pencil, RotateCcw, Search, Star, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { useUrlParam } from '../../app/url-state';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { StatusBadge } from '../../components/ui/status-badge';
import type { PriceListDto, PriceListPatch } from './price-lists.api';
import {
  useAssignPriceListCustomersMutation, usePriceListCustomers, usePriceListPage, usePriceListPageBounds, useUpdatePriceListMutation,
} from './price-lists.queries';

export function PriceListHeaderCard({ active }: { active: PriceListDto }) {
  const { t } = useTranslation(['inventory', 'common']);
  const updateMut = useUpdatePriceListMutation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const isActive = active.status === 'active';

  function openEdit() {
    setNameDraft(active.name);
    setDescDraft(active.description ?? '');
    setEditingId(active.id);
  }

  async function applyUpdate(payload: PriceListPatch) {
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

  if (editingId === active.id) {
    return (
      <Container>
        <form onSubmit={(e) => void handleSaveMeta(e)} className="space-y-3 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label={t('priceLists.create.name')} value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} required />
            <Input label={t('priceLists.create.description')} value={descDraft} onChange={(e) => setDescDraft(e.target.value)} />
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
              <Button type="button" size="sm" variant={active.isDefault ? 'dark' : 'outline'} disabled={updateMut.isPending}
                onClick={() => void applyUpdate({ isDefault: !active.isDefault })}>
                <Star className="size-4" />
                {active.isDefault ? t('priceLists.actions.clearDefault') : t('priceLists.actions.setDefault')}
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" disabled={updateMut.isPending}
              onClick={() => void applyUpdate({ status: isActive ? 'inactive' : 'active' })}>
              {isActive ? <Archive className="size-4" /> : <RotateCcw className="size-4" />}
              {isActive ? t('priceLists.actions.archive') : t('priceLists.actions.activate')}
            </Button>
          </>
        )}
      />
    </Container>
  );
}

export function PriceListCustomersCard({ active }: { active: PriceListDto }) {
  const { t } = useTranslation('inventory');
  const paging = usePriceListPage('customer', 20);
  const [filter, setFilter] = useUrlParam('assignedOnly', '0');
  const assignedOnly = filter === '1';
  const query = usePriceListCustomers(active.id, paging.filter, assignedOnly);

  usePriceListPageBounds(paging, query);

  const mutation = useAssignPriceListCustomersMutation();
  const loading = paging.isSearchPending || query.isFetching;

  function toggleAssignedOnly() {
    setFilter(assignedOnly ? '0' : '1');
    paging.pagination.onPageChange(0);
  }

  async function toggle(customerId: string, assigned: boolean) {
    try {
      await mutation.mutateAsync({ id: active.id, customerId, assigned });
      toast.success(t('priceLists.toast.customersUpdated'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <Container>
      <ContainerHeader title={t('priceLists.assignedHeading')} />
      <ContainerSection className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
            <Input aria-label={t('priceLists.searchCustomers')} placeholder={t('priceLists.searchCustomers')} maxLength={120}
              value={paging.search} onChange={(e) => paging.onSearch(e.target.value)} hasLeadingIcon />
          </div>
          <Button type="button" size="sm" variant={assignedOnly ? 'dark' : 'outline'} aria-pressed={assignedOnly} onClick={toggleAssignedOnly}>
            {t('priceLists.assignedOnly')}
          </Button>
        </div>
        {query.isError && <QueryErrorState title={t('priceLists.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}
        {query.isPending && <p className="text-sm text-ui-fg-muted">{t('priceLists.loading')}</p>}
        {query.data?.total === 0 && <p className="py-4 text-center text-sm text-ui-fg-muted">{t('priceLists.noMatches')}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-busy={loading}>
          {query.data?.customers.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-ui-bg-component px-3 py-2 text-sm shadow-borders-base transition-colors hover:bg-ui-bg-base-hover">
              <span className="min-w-0 truncate">
                <span className="font-medium text-ui-fg-base">{c.name}</span>
                <span className="font-mono-num text-ui-fg-subtle"> ({c.accountNumber})</span>
              </span>
              <input type="checkbox" checked={c.assigned} disabled={mutation.isPending || loading || (!c.assigned && active.status !== 'active')}
                onChange={(e) => void toggle(c.id, e.target.checked)} className="size-4 shrink-0 cursor-pointer accent-emerald-600" />
            </label>
          ))}
        </div>
      </ContainerSection>
      <PaginationBar flush {...paging.pagination} total={query.data?.total ?? 0} />
    </Container>
  );
}
