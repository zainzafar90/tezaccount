import { useState } from 'react';
import { Archive, Landmark, Plus, RotateCcw } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { ActionMenu } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { SectionHeader } from '../../components/ui/section-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { TaxActionDrawer, type TaxActionKind } from './tax-action-drawer';
import { TaxAnnexSection } from './tax-annex-section';
import { useTaxMutations, useTaxOverview } from './tax.queries';

const FISCAL_MODE_KEYS: Record<string, ParseKeys<'tax'>> = {
  live: 'page.fiscalModes.live',
  sandbox: 'page.testMode',
  off: 'page.fiscalModes.off',
};

export function TaxPage() {
  const [drawerKind, setDrawerKind] = useState<TaxActionKind | null>(null);
  const { t } = useTranslation(['tax', 'common']);
  const { currencyPrefix } = useLocale();
  const taxQuery = useTaxOverview();
  const { updateRate } = useTaxMutations();

  async function handleToggleRate(id: string, status: string) {
    const next = status === 'active' ? 'inactive' : 'active';

    try {
      await updateRate.mutateAsync({ id, payload: { status: next } });
      toast.success(next === 'active' ? t('page.rateActivated') : t('page.rateArchived'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  if (taxQuery.isPending && !taxQuery.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  if (taxQuery.isError || !taxQuery.data) {
    return (
      <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
        {t('page.loadFailed')}
      </div>
    );
  }

  const data = taxQuery.data;

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('page.title')}
        subtitle={t('page.subtitle')}
        badge={<Badge color="zinc">{t('page.fbrBadge', { mode: t(FISCAL_MODE_KEYS[data.organization.fiscalMode] ?? 'page.fiscalModes.unknown') })}</Badge>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setDrawerKind('wht_remit')}>
              <Landmark className="size-3.5" />
              <span>{t('page.payWht')}</span>
            </Button>
            <Button size="sm" variant="primary" onClick={() => setDrawerKind('rate')}>
              <Plus className="size-3.5" />
              <span>{t('page.addRate')}</span>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: t('page.cards.collected'), value: formatDisplayCurrency(data.summary.outputGst, currencyPrefix), cls: 'text-[var(--ui-fg-base)]' },
          { label: t('page.cards.credit'), value: formatDisplayCurrency(data.summary.inputGst, currencyPrefix), cls: 'text-[var(--ui-fg-base)]' },
          {
            label: t('page.cards.netPayable'),
            value: formatDisplayCurrency(data.summary.netGstPayable, currencyPrefix),
            cls: data.summary.netGstPayable > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: t('page.cards.whtPayable'),
            value: formatDisplayCurrency(data.summary.whtPayable, currencyPrefix),
            cls: data.summary.whtPayable > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
          },
        ].map((card) => (
          <div key={card.label} className="ui-card p-3.5">
            <p className="text-xs text-[var(--ui-fg-muted)]">{card.label}</p>
            <p className={`mt-1 font-mono-num text-lg font-medium ${card.cls}`}>{card.value}</p>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">{t('page.ratesTitle')}</h3>
        <TableContainer>
          <table className="w-full min-w-[660px] table-fixed text-start">
            <colgroup>
              <col style={{ width: '12%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '28%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: 64 }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.type')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.code')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.name')}</th>
                <th className="px-3.5 py-2.5 text-end">{t('page.columns.rate')}</th>
                <th className="px-3.5 py-2.5 text-end">{t('page.columns.nonFiler')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
                <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
              </tr>
            </thead>
            <tbody>
              {data.rates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[13px] text-[var(--ui-fg-muted)]">
                    {t('page.emptyRates')}
                  </td>
                </tr>
              ) : (
                data.rates.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-2"><Badge color="zinc">{r.taxType}</Badge></td>
                    <td className="font-mono-num truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]">{r.code}</td>
                    <td className="truncate px-3.5 py-2 text-[var(--ui-fg-base)]" title={r.name}>{r.name}</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-base)]">{r.ratePct}%</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-muted)]">
                      {r.additionalRatePct > 0 ? `+${r.additionalRatePct}%` : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={r.status} /></td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <ActionMenu
                        variant="icon"
                        ariaLabel={`${t('common:fields.actions')} ${r.code}`}
                        items={[{
                          label: r.status === 'active' ? t('page.archive') : t('page.activate'),
                          icon: r.status === 'active' ? <Archive /> : <RotateCcw />,
                          disabled: updateRate.isPending,
                          onClick: () => void handleToggleRate(r.id, r.status),
                        }]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableContainer>
      </div>

      <TaxAnnexSection isRegistered={Boolean(data.organization.ntn || data.organization.stn)} />

      <TaxActionDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />
    </div>
  );
}
