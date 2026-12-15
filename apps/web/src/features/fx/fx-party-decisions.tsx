import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  fxPartyModeSchema, type FxPartyDecision, type FxPartyDesk, type FxPartyMode, type FxPartyPreview,
  type FxPartyType, type FxPartyPolicy as Policy,
} from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { usePartyWrites } from './fx.queries';

type Request = FxPartyDesk['pending'][number];

function formatted(value: string) {
  const [amount = '', fraction] = value.split('.');
  const grouped = amount.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return fraction ? grouped + '.' + fraction : grouped;
}

export function hasFxDelta(preview: FxPartyPreview) {
  return preview.rows.some(row => /[1-9]/.test(row.gainLoss));
}

export function FxReviewValues({ preview }: { preview: FxPartyPreview }) {
  const { t } = useTranslation('fx');

  return (
    <div className="space-y-2" aria-live="polite">
      <h3 className="text-sm font-semibold text-ui-fg-base">{t('party.impact', { base: preview.baseCurrency })}</h3>
      {preview.rows.map((row, i) => (
        <div key={i} className="rounded-lg border border-ui-border-base p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <strong className="break-all text-ui-fg-base">{row.partyName}</strong>
            <span className="font-mono-num">{row.currencyCode} {formatted(row.foreignBalance)} × {row.closingRate}</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              [t('party.book'), formatted(row.historicalBase)],
              [t('party.closing'), formatted(row.closingBase)],
              [t('page.gainLoss'), formatted(row.gainLoss)],
            ].map(([title, value]) => (
              <div key={title}>
                <dt className="text-xs text-ui-fg-subtle">{title}</dt>
                <dd className="break-all font-mono-num font-semibold text-ui-fg-base">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

export function FxPartyPolicy({ mode, partyType, editable }: { mode: FxPartyMode; partyType: FxPartyType; editable: boolean }) {
  const { t } = useTranslation('fx');
  const { policy } = usePartyWrites();
  const [draft, setDraft] = useState<Policy>();
  const { formProps, postButtonProps } = usePostingForm(save);
  const options = [
    { value: 'preview', label: t('party.viewOnly') },
    { value: 'post', label: t('party.direct') },
    { value: 'approval', label: t('party.review') },
  ];
  const modeName = options.find(item => item.value === mode)?.label;

  async function save() {
    if (!editable || !draft || mode === draft.mode) {
      return;
    }

    try {
      await policy.mutateAsync(draft);
      toast.success(t('party.saved'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setDraft(undefined);
    }
  }

  if (!editable || draft === undefined) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ui-tag-neutral-bg px-3 py-2 text-xs">
        <span>{t('party.setting')} · <strong>{modeName}</strong></span>
        {editable && <Button size="xs" variant="outline" onClick={() => setDraft({ partyType, previousMode: mode, mode })}>{t('party.change')}</Button>}
      </div>
    );
  }

  return (
    <form {...formProps} className="flex flex-wrap items-end gap-2 rounded-lg bg-ui-tag-neutral-bg p-3">
      <Select
        label={t('party.setting')} value={draft.mode} options={options} disabled={policy.isPending}
        onChange={value => setDraft({ ...draft, mode: fxPartyModeSchema.parse(value) })}
      />
      <Button size="sm" {...postButtonProps} disabled={policy.isPending || mode === draft.mode}>{t('party.save')}</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => setDraft(undefined)} disabled={policy.isPending}>{t('party.cancel')}</Button>
    </form>
  );
}

function ReviewRequest({ item, mode }: { item: Request; mode: FxPartyMode }) {
  const { t } = useTranslation('fx');
  const { decide } = usePartyWrites();
  const [reason, setReason] = useState('');
  const [rejection, setRejection] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const { id, selection, preview, own, canDecide } = item;
  const { formProps, postButtonProps } = usePostingForm(respond);

  async function respond() {
    const input: FxPartyDecision = rejection ? { id, decision: 'reject', reason: reason.trim() } : { id, decision: 'approve' };

    try {
      const response = await decide.mutateAsync({ input, key });

      toast.success(response.status === 'posted' ? t('party.posted') : t('party.rejected'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  function toggleReject() {
    setKey(crypto.randomUUID());
    setRejection(value => !value);
  }

  return (
    <details className="rounded-lg border border-amber-500/40 p-3">
      <summary className="cursor-pointer break-words text-sm font-medium">
        {preview.rows[0]?.partyName} · {selection.revaluationDate} · {own ? t('party.own') : t('party.awaiting')}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs">{t('party.reversal')} · {selection.reversalDate}</p>
        {selection.notes && <p className="break-words text-sm">{selection.notes}</p>}
        <FxReviewValues preview={preview} />
        {canDecide && (
          <form {...formProps} className="space-y-3">
            {rejection && (
              <Input label={t('party.reason')} value={reason} maxLength={500} disabled={decide.isPending} onChange={event => setReason(event.target.value)} />
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={decide.isPending || (rejection ? !reason.trim() : mode !== 'approval')} {...postButtonProps}>
                {rejection ? t('party.confirmReject') : t('party.approve')}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={toggleReject} disabled={decide.isPending}>
                {rejection ? t('party.cancel') : t('party.reject')}
              </Button>
            </div>
          </form>
        )}
      </div>
    </details>
  );
}

export function FxPartyDecisions({ requests, mode }: { requests: Request[]; mode: FxPartyMode }) {
  const { t } = useTranslation('fx');

  if (!requests.length) {
    return null;
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{t('party.awaiting')} ({requests.length})</h3>
      {requests.map(item => <ReviewRequest key={item.id} item={item} mode={mode} />)}
    </div>
  );
}
