import type { FormEvent, RefObject } from 'react';
import { Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { StatusBadge } from '../../components/ui/status-badge';
import type { PriceListDto } from './price-lists.api';
import { useCreatePriceListMutation, type PriceListPage } from './price-lists.queries';

export interface PriceListsSidebarProps {
  formRef: RefObject<HTMLFormElement | null>;
  priceLists: PriceListDto[];
  paging: PriceListPage;
  total: number;
  activeId: string | undefined;
  onSelect: (id: string) => void;
  newName: string;
  newDesc: string;
  onNewNameChange: (name: string) => void;
  onNewDescChange: (desc: string) => void;
}

export function PriceListsSidebar({
  formRef, priceLists, paging, total, activeId, onSelect, newName, newDesc, onNewNameChange, onNewDescChange,
}: PriceListsSidebarProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const createMut = useCreatePriceListMutation();

  async function handleCreateList(e: FormEvent) {
    e.preventDefault();

    if (!newName.trim()) {
      return;
    }

    try {
      const res = await createMut.mutateAsync({ name: newName.trim(), description: newDesc.trim() || undefined, isDefault: false });

      onSelect(res.priceList.id);
      onNewNameChange('');
      onNewDescChange('');
      toast.success(t('priceLists.toast.created', { name: res.priceList.name }));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <div className="min-w-0 space-y-3 lg:col-span-4">
      <Container>
        <ContainerHeader level="h1" title={t('priceLists.title')} subtitle={t('priceLists.subtitle')} />
        <ContainerSection>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
            <Input aria-label={t('priceLists.searchLists')} placeholder={t('priceLists.searchLists')} maxLength={120}
              value={paging.search} onChange={(e) => paging.onSearch(e.target.value)} hasLeadingIcon />
          </div>
        </ContainerSection>
        {priceLists.length === 0 && (
          <p className="px-4 py-6 text-center text-sm text-ui-fg-muted sm:px-6">
            {paging.search ? t('priceLists.noMatches') : t('priceLists.empty')}
          </p>
        )}
        {priceLists.map((pl) => (
          <button
            key={pl.id}
            type="button"
            aria-current={activeId === pl.id || undefined}
            onClick={() => onSelect(pl.id)}
            className={cn(
              'flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-start outline-none transition-colors focus-visible:bg-ui-bg-base-hover sm:px-6',
              activeId === pl.id ? 'bg-ui-bg-highlight' : 'hover:bg-ui-bg-base-hover'
            )}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ui-fg-base">{pl.name}</p>
              <p className="text-sm text-ui-fg-subtle">{t('priceLists.summary', {
                rates: t('priceLists.rateCount', { count: pl.productCount }),
                customers: t('priceLists.customerCount', { count: pl.customerCount }),
              })}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {pl.isDefault && <Badge color="emerald">{t('priceLists.actions.defaultBadge')}</Badge>}
              <StatusBadge status={pl.status} />
            </div>
          </button>
        ))}
        <PaginationBar flush {...paging.pagination} total={total} />
      </Container>

      <Container>
        <ContainerHeader title={t('priceLists.create.heading')} />
        <ContainerSection>
          <form ref={formRef} onSubmit={(e) => void handleCreateList(e)} className="space-y-3">
            <Input label={t('priceLists.create.name')} placeholder={t('priceLists.create.namePlaceholder')} value={newName} onChange={(e) => onNewNameChange(e.target.value)} required />
            <Input label={t('priceLists.create.description')} placeholder={t('priceLists.create.descriptionPlaceholder')} value={newDesc} onChange={(e) => onNewDescChange(e.target.value)} />
            <div className="flex justify-end">
              <Button type="submit" size="sm" variant="primary" disabled={createMut.isPending}>
                <Plus className="size-4" /> {t('priceLists.create.submit')}
              </Button>
            </div>
          </form>
        </ContainerSection>
      </Container>
    </div>
  );
}
