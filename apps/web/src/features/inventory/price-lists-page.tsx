import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { positiveMoneySchema } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { Container } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { PriceListCustomersCard, PriceListHeaderCard } from './price-list-cards';
import { PriceListRatesCard, type DraftRate } from './price-list-rates-card';
import {
  usePriceListPage, usePriceListPageBounds, usePriceListsOverview, useRemovePriceListRateMutation, useSavePriceListRatesMutation,
} from './price-lists.queries';
import { PriceListsSidebar } from './price-lists-sidebar';

export interface PriceListsPageProps {
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function PriceListsPage({ initialAction, actionSeq, onConsumeAction }: PriceListsPageProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('inventory');
  const paging = usePriceListPage('tier', 12);
  const [selectedId, setSelectedId] = useUrlParam('selectedId', '');
  const query = usePriceListsOverview(paging.filter, selectedId);

  usePriceListPageBounds(paging, query);

  const ratesMut = useSavePriceListRatesMutation();
  const removeRateMut = useRemovePriceListRateMutation();
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Record<string, DraftRate>>>({});
  const formWrapRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (initialAction === 'new' && query.data) {
      formWrapRef.current?.querySelector('input')?.focus();
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, query.data, onConsumeAction]);

  if (query.isError && !query.data) {
    return <QueryErrorState title={t('priceLists.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (query.isPending || !query.data) {
    return <PageSkeleton variant="split" label={t('priceLists.loading')} />;
  }

  const data = query.data;
  const active = query.isPlaceholderData && selectedId && data.selected?.id !== selectedId ? null : data.selected;
  const draftRates = active ? drafts[active.id] ?? {} : {};

  async function handleSaveRates() {
    if (!active) {
      return;
    }

    const items = Object.entries(draftRates)
      .map(([productId, v]) => ({ productId, customPriceMajor: v.price.trim(), overrideDiscounts: v.override }));

    if (!items.length || items.some((item) => !positiveMoneySchema.safeParse(item.customPriceMajor).success)) {
      toast.info(t('priceLists.toast.enterRate'));

      return;
    }

    try {
      await ratesMut.mutateAsync({ id: active.id, items });
      setDrafts(({ [active.id]: _saved, ...rest }) => rest);
      toast.success(t('priceLists.toast.saved', { count: items.length }));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleRemoveRate(productId: string) {
    if (!active) {
      return;
    }

    try {
      await removeRateMut.mutateAsync({ id: active.id, productId });
      setDrafts((prior) => {
        const { [productId]: _removed, ...rest } = prior[active.id] ?? {};

        return { ...prior, [active.id]: rest };
      });
      toast.success(t('priceLists.toast.rateRemoved'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
      <PriceListsSidebar formRef={formWrapRef} priceLists={data.priceLists} paging={paging} total={data.total}
        activeId={active?.id} onSelect={setSelectedId}
        newName={newName} newDesc={newDesc} onNewNameChange={setNewName} onNewDescChange={setNewDesc} />

      <div className="min-w-0 space-y-3 lg:col-span-8">
        {!active && (
          <Container>
            <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('priceLists.selectPrompt')}</p>
          </Container>
        )}
        {active && (
          <>
            <PriceListHeaderCard active={active} />
            <PriceListRatesCard active={active} draftRates={draftRates} currencyPrefix={currencyPrefix}
              isLocked={ratesMut.isPending || removeRateMut.isPending}
              onChangeDraft={(pid, next) => setDrafts((prior) => ({
                ...prior, [active.id]: { ...prior[active.id], [pid]: next },
              }))}
              onSave={() => void handleSaveRates()}
              onRemoveRate={(pid) => void handleRemoveRate(pid)}
            />
            <PriceListCustomersCard active={active} />
          </>
        )}
      </div>
    </div>
  );
}
