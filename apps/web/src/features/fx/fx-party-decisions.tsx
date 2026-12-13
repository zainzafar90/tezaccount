import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { FxPartyDecision, FxPartyDesk, FxPartyMode } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { usePartyWrites } from './fx-party.api';
import { FxReviewValues } from './fx-review-values';

interface Props {
  requests: FxPartyDesk['pending'];
  mode: FxPartyMode;
}

function ReviewRequest({ item, mode }: { item: Props['requests'][number]; mode: FxPartyMode }) {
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
              <Input
                label={t('party.reason')} value={reason} maxLength={500} disabled={decide.isPending}
                onChange={event => setReason(event.target.value)}
              />
            )}
            <div className="flex flex-wrap gap-2">
              {rejection ? (
                <Button
                  size="sm" disabled={decide.isPending || !reason.trim()}
                  {...postButtonProps}
                >
                  {t('party.confirmReject')}
                </Button>
              ) : (
                <Button size="sm" disabled={decide.isPending || mode !== 'approval'} {...postButtonProps}>
                  {t('party.approve')}
                </Button>
              )}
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

export function FxPartyDecisions({ requests, mode }: Props) {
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
