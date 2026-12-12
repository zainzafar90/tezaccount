import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { addDaysIso } from '@tezaccount/accounting-core';
import type { FxPartyType } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePartyFx, usePartyWrites, useReviewPreview } from './fx-party.api';
import { FxPartyDecisions } from './fx-party-decisions';
import { FxPartyPolicy } from './fx-party-policy';
import { FxReviewValues, hasFxDelta } from './fx-review-values';

interface Props {
  today: string;
  partyType: FxPartyType;
  onClose: () => void;
}

export function FxPartyDrawer({ today, partyType, onClose }: Props) {
  const { t } = useTranslation('fx');
  const [date, setDate] = useState(today);
  const [reversal, setReversal] = useState(() => addDaysIso(today, 1));
  const [selected, setSelected] = useState<string[]>([]);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const desk = usePartyFx(date, partyType);
  const preview = useReviewPreview();
  const { submit } = usePartyWrites();
  const { formProps, postButtonProps } = usePostingForm(confirm);

  const { data } = desk;
  const mode = data?.modes[partyType] ?? 'preview';
  const positions = data?.positions ?? [];
  const options = new Map<string, { name: string; rows: typeof positions }>();

  for (const row of positions) {
    const group = options.get(row.partyId) ?? { name: row.partyName, rows: [] };

    group.rows.push(row);
    options.set(row.partyId, group);
  }


  const currencies = [...new Set(positions.filter(row => selected.includes(row.partyId)).map(row => row.currencyCode))];
  const matches = [...options].filter(([, { name }]) => name.toLowerCase().includes(search.trim().toLowerCase()));
  const busy = submit.isPending || preview.isPending;
  const canPreview = date && reversal > date && selected.length && options.size && !desk.isFetching
    && selected.every(id => options.has(id));

  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }

  function showPreview() {
    const closingRates = Object.fromEntries(currencies.flatMap(code => {
      const value = rates[code]?.trim();

      return value ? [[code, value]] : [];
    }));

    setKey(crypto.randomUUID());
    preview.mutate({
      partyType, partyIds: selected, revaluationDate: date, reversalDate: reversal, closingRates, notes: notes.trim() || undefined,
    }, { onError: error => toast.error(apiErrorMessage(error)) });
  }

  async function confirm() {
    if (!preview.data || !preview.variables || busy) {
      return;
    }

    try {
      const input = { selection: preview.variables, fingerprint: preview.data.fingerprint };
      const response = await submit.mutateAsync({ input, key });

      toast.success(response.status === 'pending' ? t('party.queued') : t('party.posted'));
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
      isOpen onClose={dismiss} size="xl"
      title={partyType === 'supplier' ? t('party.supplier') : t('party.customer')} subtitle={t('party.scope')}
    >
      <div className="space-y-4 text-zinc-800 dark:text-zinc-200">
        {preview.data ? (
          <>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span>{t('party.date')} · {date}</span>
              <span>{t('party.reversal')} · {reversal}</span>
            </div>
            {notes && <p className="break-words text-sm">{notes}</p>}
            <FxReviewValues preview={preview.data} />
            {mode === 'preview' && <p className="text-sm">{t('party.viewOnly')}</p>}
            {!hasFxDelta(preview.data) && <p className="text-sm">{t('party.noDelta')}</p>}
            <form {...formProps} className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => preview.reset()} disabled={busy}>{t('party.edit')}</Button>
              {mode !== 'preview' && data?.canSubmit && preview.data.mode === mode && hasFxDelta(preview.data) && (
                <Button {...postButtonProps} disabled={busy}>{mode === 'approval' ? t('party.submit') : t('party.post')}</Button>
              )}
            </form>
          </>
        ) : (
          <>
            {data && (
              <>
                <FxPartyPolicy mode={mode} editable={data.canConfigure} partyType={partyType} />
                <FxPartyDecisions mode={mode} requests={data.pending} />
              </>
            )}
            <fieldset className="space-y-4" disabled={busy}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  type="date" label={t('party.date')} value={date} required disabled={busy}
                  onChange={e => {
                    const next = e.target.value;

                    setDate(next);
                    setReversal(next ? addDaysIso(next, 1) : '');
                    setSelected([]);
                    setRates({});
                  }}
                />
                <Input type="date" label={t('party.reversal')} value={reversal} required disabled={busy} onChange={e => setReversal(e.target.value)} />
              </div>
              {reversal <= date && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{t('party.later')}</p>}
              {desk.isError && <p role="alert">{apiErrorMessage(desk.error)}</p>}
              {desk.isPending && date && <p role="status">{t('page.loading')}</p>}
              {data && !options.size && <p className="text-sm">{t('party.empty')}</p>}
              {options.size > 0 && (
                <div className="space-y-2">
                  <Input label={t('party.search', { selected: selected.length })} value={search} onChange={e => setSearch(e.target.value)} />
                  <div className="max-h-52 divide-y divide-zinc-200 overflow-y-auto rounded-xl border border-zinc-200 dark:divide-white/10 dark:border-white/10">
                    {!matches.length && <p className="p-3 text-sm">{t('party.noMatch')}</p>}
                    {matches.map(([id, { name, rows }]) => (
                      <label key={id} className="flex cursor-pointer items-center gap-3 p-3 text-sm">
                        <input
                          type="checkbox" className="size-4 shrink-0 accent-emerald-600" checked={selected.includes(id)}
                          disabled={selected.length >= 100 && !selected.includes(id)} onChange={() => toggle(id)}
                        />
                        <span className="flex-1 break-all font-medium">{name}</span>
                        <span className="text-end font-mono-num text-xs">
                          {rows.map(row => (
                            <span className="block" key={row.currencyCode}>{row.currencyCode} {row.foreignBalance}</span>
                          ))}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {currencies.map(code => (
                <Input
                  key={code} label={t('party.rate', { code })} isMono inputMode="decimal" placeholder={t('party.auto')}
                  value={rates[code] ?? ''} onChange={e => setRates({ ...rates, [code]: e.target.value })}
                />
              ))}
              {options.size > 0 && <Input label={t('party.notes')} value={notes} maxLength={500} onChange={e => setNotes(e.target.value)} />}
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>{t('party.cancel')}</Button>
              <Button onClick={showPreview} disabled={busy || !canPreview}>{t('party.preview')}</Button>
            </div>
          </>
        )}
      </div>
    </SheetDialog>
  );
}
