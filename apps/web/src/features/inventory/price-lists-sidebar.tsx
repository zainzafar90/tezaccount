import { forwardRef, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { StatusBadge } from '../../components/ui/status-badge';
import type { PriceListPage } from './use-price-list-page';
import type { PriceListDto } from './price-lists.api';

export interface PriceListsSidebarProps {
  priceLists: PriceListDto[];
  paging: PriceListPage;
  total: number;
  activeId: string | undefined;
  newName: string;
  newDesc: string;
  isCreating: boolean;
  onNameChange: (value: string) => void;
  onDescChange: (value: string) => void;
  onCreate: (e: FormEvent) => void;
  onSelect: (id: string) => void;
}

export const PriceListsSidebar = forwardRef<HTMLFormElement, PriceListsSidebarProps>(function PriceListsSidebar(
  { priceLists, paging, total, activeId, newName, newDesc, isCreating, onNameChange, onDescChange, onCreate, onSelect },
  ref
) {
  const { t } = useTranslation(['inventory', 'common']);

  return (
    <div className="min-w-0 space-y-3 lg:col-span-4">
      <Container>
        <ContainerHeader level="h1" title={t('priceLists.title')} subtitle={t('priceLists.subtitle')} />
        <ContainerSection>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
            <Input
              aria-label={t('priceLists.searchLists')}
              placeholder={t('priceLists.searchLists')}
              maxLength={120}
              value={paging.search}
              onChange={(e) => paging.onSearch(e.target.value)}
              hasLeadingIcon
            />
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
          <form ref={ref} onSubmit={onCreate} className="space-y-3">
            <Input label={t('priceLists.create.name')} placeholder={t('priceLists.create.namePlaceholder')} value={newName} onChange={(e) => onNameChange(e.target.value)} required />
            <Input label={t('priceLists.create.description')} placeholder={t('priceLists.create.descriptionPlaceholder')} value={newDesc} onChange={(e) => onDescChange(e.target.value)} />
            <div className="flex justify-end">
              <Button type="submit" size="sm" variant="primary" disabled={isCreating}>
                <Plus className="size-4" /> {t('priceLists.create.submit')}
              </Button>
            </div>
          </form>
        </ContainerSection>
      </Container>
    </div>
  );
});
