import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { fxPartyModeSchema, type FxPartyMode, type FxPartyType, type FxPartyPolicy as Policy } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { usePartyWrites } from './fx-party.api';

interface Props {
  mode: FxPartyMode;
  partyType: FxPartyType;
  editable: boolean;
}

export function FxPartyPolicy({ mode, partyType, editable }: Props) {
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-100 px-3 py-2 text-xs dark:bg-white/5">
        <span>{t('party.setting')} · <strong>{modeName}</strong></span>
        {editable && <Button size="xs" variant="outline" onClick={() => setDraft({ partyType, previousMode: mode, mode })}>{t('party.change')}</Button>}
      </div>
    );
  }

  return (
    <form {...formProps} className="flex flex-wrap items-end gap-2 rounded-xl bg-zinc-100 p-3 dark:bg-white/5">
      <Select
        label={t('party.setting')} value={draft.mode} options={options} disabled={policy.isPending}
        onChange={value => setDraft({ ...draft, mode: fxPartyModeSchema.parse(value) })}
      />
      <Button size="sm" {...postButtonProps} disabled={policy.isPending || mode === draft.mode}>{t('party.save')}</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => setDraft(undefined)} disabled={policy.isPending}>{t('party.cancel')}</Button>
    </form>
  );
}
