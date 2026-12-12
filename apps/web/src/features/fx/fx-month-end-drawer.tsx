import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { addDaysIso } from '@tezaccount/accounting-core';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { FxOverviewDto } from './fx.api';
import { useMonthEndPreview } from './fx-party.api';
import { FxReviewValues, hasFxDelta } from './fx-review-values';
import { useFxExposures, useFxMutations } from './fx.queries';

export function FxMonthEndDrawer({
  data,
  onClose,
}: {
  data: FxOverviewDto;
  onClose: () => void;
}) {
  const { t } = useTranslation('fx');
  const preview = useMonthEndPreview();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const { currencyPrefix } = useLocale();
  const [revaluationDate, setRevaluationDate] = useState(data.today);
  const [reversalDate, setReversalDate] = useState(() => addDaysIso(data.today, 1));
  const [rateOverrides, setRateOverrides] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const exposuresQuery = useFxExposures(revaluationDate, Boolean(revaluationDate));
  const { runMonthEndRevaluation } = useFxMutations();
  const { formProps, postButtonProps } = usePostingForm(handleSubmit);
  const bankAndLcOnly = exposuresQuery.data?.modes?.supplier !== 'post';
  const exposures = (exposuresQuery.data?.exposures ?? []).filter(item => !bankAndLcOnly || item.kind !== 'ap_control');
  const busy = preview.isPending || runMonthEndRevaluation.isPending;
  const uniqueCurrencies = [...new Set(exposures.map((e) => e.currencyCode))];

  function latestSavedRateFor(ccy: string): string {
    const found = data.rates.find((r) => r.currencyCode === ccy && r.effectiveDate <= revaluationDate);

    return found ? String(found.rateToBase) : '';
  }

  async function handleSubmit() {
    const closingRates: Record<string, string> = {};

    for (const ccy of uniqueCurrencies) {
      const val = (rateOverrides[ccy] ?? '').trim();

      if (val) {
        closingRates[ccy] = val;
      }
    }

    if (busy) {
      return;
    }

    try {
      if (!preview.data || !preview.variables) {
        setKey(crypto.randomUUID());
        await preview.mutateAsync({ revaluationDate, reversalDate, bankAndLcOnly, closingRates, notes: notes.trim() || undefined });

        return;
      }

      await runMonthEndRevaluation.mutateAsync({
        payload: { ...preview.variables, fingerprint: preview.data.fingerprint }, key,
      });
      toast.success(t('party.posted'));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  function dismiss() {
    if (!busy) {
      onClose();
    }
  }

  return (
    <SheetDialog
      isOpen
      onClose={dismiss}
      title={t('party.monthTitle')}
      subtitle={bankAndLcOnly ? t('party.bankOnly') : t('party.batch')}
      size="xl"
    >
      <form className="space-y-4" {...formProps}>
        {preview.data ? (
          <>
            <p className="text-sm">{revaluationDate} · {t('party.reversal')} {reversalDate}</p>
            <FxReviewValues preview={preview.data} />
          </>
        ) : (
          <fieldset className="space-y-4" disabled={busy}>
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="date" disabled={busy}
                label={t('party.date')}
                value={revaluationDate}
                onChange={(e) => {
                  setRevaluationDate(e.target.value);
                  setReversalDate(e.target.value ? addDaysIso(e.target.value, 1) : '');
                }}
                required
              />
              <Input
                type="date" disabled={busy}
                label={t('party.reversal')}
                value={reversalDate}
                onChange={(e) => setReversalDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('party.open')}</p>
              {exposuresQuery.isPending && (
                <p className="text-xs text-zinc-500">{t('party.scanning')}</p>
              )}
              {exposuresQuery.isError && <p role="alert">{apiErrorMessage(exposuresQuery.error)}</p>}
              {exposuresQuery.isSuccess && exposures.length === 0 && (
                <p className="rounded-lg border border-zinc-950/10 bg-zinc-50 p-3 text-xs text-zinc-500 dark:border-white/10 dark:bg-white/5">
                  {t('party.empty')}
                </p>
              )}
              {!exposuresQuery.isPending && exposures.length > 0 && (
                <div className="divide-y divide-zinc-950/5 rounded-xl border border-zinc-950/10 text-xs dark:divide-white/5 dark:border-white/10">
                  {exposures.map((exp) => {
                    let badgeColor: 'emerald' | 'sky' | 'amber' = 'amber';
                    let badgeLabel = 'AP';

                    if (exp.kind === 'bank_account') {
                      badgeColor = 'emerald';
                      badgeLabel = t('party.bank');
                    } else if (exp.kind === 'lc_liability') {
                      badgeColor = 'sky';
                      badgeLabel = 'LC';
                    }

                    return (
                      <div key={`${exp.kind}-${exp.accountCode}-${exp.partyId ?? 'acct'}-${exp.currencyCode}`} className="flex items-center justify-between gap-3 px-3 py-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Badge color={badgeColor}>{badgeLabel}</Badge>
                            <span className="truncate font-semibold text-zinc-900 dark:text-white">
                              {exp.partyName ? `${exp.partyName} (${exp.accountCode})` : `${exp.accountCode} ${exp.accountName}`}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-end font-mono-num">
                          <p className="font-semibold text-zinc-900 dark:text-white">
                            {formatDisplayCurrency(exp.foreignBalance, exp.currencyCode)}
                          </p>
                          <p className="text-[11px] text-zinc-500">{t('party.book')} {formatDisplayCurrency(exp.historicalBase, currencyPrefix)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {uniqueCurrencies.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {uniqueCurrencies.map((ccy) => {
                  const savedHint = latestSavedRateFor(ccy);

                  return (
                    <Input
                      key={ccy}
                      label={t('party.monthRate', { code: ccy, base: data.baseCurrency })}
                      isMono
                      placeholder={savedHint ? t('party.latest', { rate: savedHint }) : t('party.auto')}
                      value={rateOverrides[ccy] ?? ''}
                      onChange={(e) => setRateOverrides((prev) => ({ ...prev, [ccy]: e.target.value }))}
                    />
                  );
                })}
              </div>
            )}

            <Input label={t('party.notes')} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </fieldset>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{t('party.cancel')}</Button>
          {preview.data && (
            <Button type="button" variant="outline" onClick={() => preview.reset()} disabled={busy}>{t('party.edit')}</Button>
          )}
          <Button {...postButtonProps} variant="primary" disabled={busy || !exposures.length || (preview.data && !hasFxDelta(preview.data))}>
            {preview.data ? t('party.post') : t('party.preview')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
