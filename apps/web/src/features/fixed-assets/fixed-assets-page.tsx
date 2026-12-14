import { useState } from 'react';
import { Building2, Calculator, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { usePrintTemplateLabels } from '../settings/print-template-labels';
import { FixedAssetDrawer, type FixedAssetDrawerKind } from './fixed-asset-drawer';
import { FixedAssetDisposeDialog, FixedAssetsTable } from './fixed-assets-table';
import type { FixedAssetRow, FixedAssetsOverviewDto } from './fixed-assets.api';
import { useFixedAssetsOverview } from './fixed-assets.queries';

const PAGE_SIZE = 25;

function matchesSearch(asset: FixedAssetRow, term: string): boolean {
  return [asset.name, asset.assetCode, asset.category, asset.branchName, asset.sourceBillNumber]
    .some((value) => value?.toLowerCase().includes(term));
}

function useFixedAssetPrint(hidden: boolean) {
  const { data: session } = useSessionQuery();
  const labels = usePrintTemplateLabels();
  const [target, setTarget] = useState<{ id: string; number: string; org?: string; user?: string }>();
  const org = session?.organization?.id;
  const user = session?.user.id;
  const canPrint = !hidden && canViewPurchaseAmounts(session)
    && hasSessionPermission(session, 'asset_register', 'view') && hasSessionPermission(session, 'asset_reports', 'print');
  const preview = target && org === target.org && user === target.user && canPrint && (
    <VoucherPdfModal
      isOpen documentType="FA" title={labels.types.FA + ' · ' + target.number}
      filename={'FA-' + target.number.replace(/[^\p{L}\p{N}._-]+/gu, '-')}
      basePdfUrl={'/api/fixed-assets/' + target.id + '/pdf'} onClose={() => setTarget(undefined)}
    />
  );

  return { canPrint, preview, open: (id: string, number: string) => setTarget({ id, number, org, user }) };
}

function FixedAssetStats({ summary, hideCost }: { summary: FixedAssetsOverviewDto['summary']; hideCost: boolean }) {
  const { t } = useTranslation('fixed-assets');
  const { currencyPrefix } = useLocale();
  const stats = [
    { label: t('summary.grossCost'), value: summary.totalCost, tone: 'text-ui-fg-base' },
    { label: t('summary.accumulatedDep'), value: summary.totalAccumulatedDep, tone: 'text-amber-700 dark:text-amber-400' },
    { label: t('summary.bookValue'), value: summary.totalNetBookValue, tone: 'text-emerald-700 dark:text-emerald-400' },
  ];

  return (
    <ContainerSection className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <p className="text-sm text-ui-fg-subtle">{stat.label}</p>
          <p className={cn('mt-1 font-mono-num text-base font-semibold sm:text-lg', stat.tone)}>{hideCost ? t('hidden') : formatDisplayCurrency(stat.value, currencyPrefix)}</p>
        </div>
      ))}
    </ContainerSection>
  );
}

export function FixedAssetsPage() {
  const { t } = useTranslation('fixed-assets');
  const [drawerKind, setDrawerKind] = useState<FixedAssetDrawerKind | null>(null);
  const [disposing, setDisposing] = useState<FixedAssetRow | null>(null);
  const list = useUrlPagedList('asset', PAGE_SIZE);
  const query = useFixedAssetsOverview();
  const { data: session } = useSessionQuery();
  const hideCost = Boolean(query.data?.hideCostAndMargin);
  const print = useFixedAssetPrint(hideCost);

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('loading')} />;
  }

  if (query.isError || !query.data) {
    return <QueryErrorState title={t('loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data;
  const canRegister = hasSessionPermission(session, 'asset_register', 'add');
  const canRunDep = hasSessionPermission(session, 'depreciation_runs', 'add') && !hideCost;
  const canDispose = hasSessionPermission(session, 'asset_disposals', 'add') && !hideCost;
  const term = list.search.trim().toLowerCase();
  const rows = term ? data.assets.filter((asset) => matchesSearch(asset, term)) : data.assets;
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(list.page, pageCount - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1" title={t('title')} subtitle={t('subtitle')}
          badge={<Badge color="sky"><Building2 className="size-3.5" /> {t('activeAssets', { count: data.summary.activeCount })}</Badge>}
          actions={
            (canRunDep || canRegister) && (
              <>
                {canRunDep && (
                  <Button size="sm" variant="outline" onClick={() => setDrawerKind('depreciation')}>
                    <Calculator className="size-4" /> {t('runDepreciation')}
                  </Button>
                )}
                {canRegister && (
                  <Button size="sm" variant="primary" onClick={() => setDrawerKind('register')}>
                    <Plus className="size-4" /> {t('registerAsset')}
                  </Button>
                )}
              </>
            )
          }
        />
        <FixedAssetStats summary={data.summary} hideCost={hideCost} />
        <ContainerSection className="py-3">
          <ListSearchInput value={list.search} onChange={list.setSearch} />
        </ContainerSection>
        <FixedAssetsTable
          assets={pageRows} emptyMessage={term ? t('noMatches') : t('empty')} hideCost={hideCost} canPrint={print.canPrint}
          canDispose={canDispose} onPrint={(asset) => print.open(asset.id, asset.assetCode)} onDispose={setDisposing}
        />
        <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={list.setPage} />
      </Container>

      {print.preview}
      <FixedAssetDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />
      {disposing && <FixedAssetDisposeDialog asset={disposing} today={data.today} onClose={() => setDisposing(null)} />}
    </div>
  );
}
