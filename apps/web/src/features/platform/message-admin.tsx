import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  messageBillingSchema, messageTermsSchema, type MessageChannel, type MessagingCenter, type MessageTerms,
} from '@tezaccount/shared';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { useMessageUpdate } from './messaging.queries';

interface AdminProps {
  center: MessagingCenter;
  channel: MessageChannel;
}

interface Draft {
  version: number;
  terms: MessageTerms;
}

export function MessageAdmin({ center, channel }: AdminProps) {
  const { t } = useTranslation('platform');
  const [draft, setDraft] = useState<Partial<Record<MessageChannel, Draft>>>({});
  const wallet = center.wallets[channel];
  const { version, terms } = draft[channel] ?? {
    version: wallet.termsVersion,
    terms: wallet.terms ?? {
      planCode: center.planCode, currency: center.currency, monthly: 0, rolloverMonths: 0, packages: [], postpaid: null,
    },
  };
  const save = useMessageUpdate('terms', () => setDraft(previous => ({ ...previous, [channel]: undefined })));
  const stale = version !== wallet.termsVersion || terms.planCode !== center.planCode || terms.currency !== center.currency;
  const valid = messageTermsSchema.safeParse(terms).success;

  function edit(fields: Partial<MessageTerms>) {
    setDraft({ ...draft, [channel]: { version, terms: { ...terms, ...fields } } });
  }

  function editPack(index: number, fields: Partial<MessageTerms['packages'][number]>) {
    edit({ packages: terms.packages.map((pack, i) => i === index ? { ...pack, ...fields } : pack) });
  }

  return (
    <div className="space-y-5">
      <fieldset className="min-w-0 space-y-3" disabled={save.isPending}>
        <legend className="text-sm font-semibold">{center.planCode} · {channel.toUpperCase()} · {center.currency}</legend>
        <p className="text-xs">{t('messaging.termsHelp')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input label={t('messaging.monthly')} type="number" min={0} value={terms.monthly}
            onChange={e => edit({ monthly: Number(e.target.value) })} />
          <Input label={t('messaging.rollover')} type="number" min={0} max={12} value={terms.rolloverMonths}
            onChange={e => edit({ rolloverMonths: Number(e.target.value) })} />
        </div>
        {terms.packages.map((pack, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-ui-border-base p-3 sm:grid-cols-2">
            <Input label={t('messaging.code')} value={pack.code} onChange={e => editPack(i, { code: e.target.value })} />
            <Input label={t('messaging.units')} type="number" min={1} value={pack.credits}
              onChange={e => editPack(i, { credits: Number(e.target.value) })} />
            <Input label={t('messaging.price')} inputMode="numeric" value={pack.priceMinor}
              onChange={e => editPack(i, { priceMinor: e.target.value })} />
            <Input label={t('messaging.days')} type="number" min={1} value={pack.validDays}
              onChange={e => editPack(i, { validDays: Number(e.target.value) })} />
            <Button size="sm" onClick={() => edit({ packages: terms.packages.filter((_, idx) => idx !== i) })}>
              {t('messaging.remove')}
            </Button>
          </div>
        ))}
        <Button size="sm" disabled={terms.packages.length >= 24}
          onClick={() => edit({ packages: [...terms.packages, { code: '', credits: 1, priceMinor: '', validDays: 30 }] })}>
          {t('messaging.add')}
        </Button>
        {center.planCode === 'enterprise_all_unlocked' && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!terms.postpaid}
              onChange={e => edit({ postpaid: e.target.checked ? { monthlyLimit: 1, unitPriceMinor: '' } : null })} />
            {t('messaging.enterprise')}
          </label>
        )}
        {terms.postpaid && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Input label={t('messaging.limit')} type="number" min={1} value={terms.postpaid.monthlyLimit}
              onChange={e => terms.postpaid && edit({ postpaid: { ...terms.postpaid, monthlyLimit: Number(e.target.value) } })} />
            <Input label={t('messaging.unitPrice')} inputMode="numeric" value={terms.postpaid.unitPriceMinor}
              onChange={e => terms.postpaid && edit({ postpaid: { ...terms.postpaid, unitPriceMinor: e.target.value } })} />
          </div>
        )}
        {stale && <p role="alert">{t('messaging.stale')}</p>}
        {!valid && <p role="alert">{t('messaging.invalid')}</p>}
        {draft[channel] && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setDraft({ ...draft, [channel]: undefined })}>{t('messaging.discard')}</Button>
            <Button variant="primary" size="sm" disabled={stale || !valid} onClick={() => save.mutate({ channel, version, terms })}>
              {t('messaging.publish')}
            </Button>
          </div>
        )}
      </fieldset>
      {!draft[channel] && wallet.terms && <GrantCredits channel={channel} center={center} />}
    </div>
  );
}

interface CreditDraft {
  kind: string;
  version: number;
  units: string;
  code: string;
  paidMinor: string;
  paidOn: string;
  agreement: string;
  validDays: string;
  reference: string;
}

function GrantCredits({ channel, center }: AdminProps) {
  const { t } = useTranslation('platform');
  const [drafts, setDrafts] = useState<Partial<Record<MessageChannel, CreditDraft>>>({});
  const wallet = center.wallets[channel];
  const draft = drafts[channel] ?? {
    kind: 'promotion', version: wallet.termsVersion, units: '', code: '', paidMinor: '', paidOn: '',
    agreement: String(wallet.termsVersion), validDays: '', reference: '',
  };
  const { kind, version, units, code, paidMinor, paidOn, agreement, validDays, reference } = draft;
  const clear = () => setDrafts(previous => ({ ...previous, [channel]: undefined }));
  const save = useMessageUpdate('entries', clear);
  const stale = version !== wallet.termsVersion;
  const termsVersion = kind === 'prepaid' ? Number(agreement) : version;
  const evidence = { kind, channel, termsVersion, reference };
  const input = messageBillingSchema.safeParse({
    ...evidence, ...kind === 'prepaid' && { code, paidMinor, paidOn }, ...kind === 'allowance' && { month: center.asOf.slice(0, 7) },
    ...kind === 'adjustment' && { direction: 'credit' },
    ...['adjustment', 'promotion'].includes(kind) && { validDays: Number(validDays) },
    ...['adjustment', 'promotion', 'debit'].includes(kind) && { units: Number(units) },
  });

  function edit(fields: Partial<CreditDraft>) {
    setDrafts({ ...drafts, [channel]: { ...draft, ...fields } });
  }

  return (
    <fieldset className="grid min-w-0 gap-3 border-t border-ui-border-base pt-3 sm:grid-cols-2" disabled={save.isPending}>
      <legend>{t('messaging.reconcile')}</legend>
      <Select label={t('messaging.kind')} value={kind} onChange={value => edit({ kind: value, reference: '' })} options={[
        { value: 'promotion', label: t('messaging.promotion') }, { value: 'adjustment', label: t('messaging.adjustment') },
        { value: 'debit', label: t('messaging.debit') }, { value: 'allowance', label: t('messaging.allowance') },
        { value: 'prepaid', label: t('messaging.prepaid') },
      ]} />
      <Input label={t('messaging.reference')} value={reference} onChange={e => edit({ reference: e.target.value })} />
      {kind === 'prepaid' && (
        <>
          <Input label={t('messaging.paidOn')} type="date" max={center.asOf} value={paidOn} onChange={e => edit({ paidOn: e.target.value })} />
          <Input label={t('messaging.agreement')} type="number" min={1} max={wallet.termsVersion}
            value={agreement} onChange={e => edit({ agreement: e.target.value })} />
          {termsVersion === wallet.termsVersion ? (
            <Select label={t('messaging.code')} value={code} onChange={value => edit({ code: value })}
              options={wallet.terms?.packages.map(pack => ({ value: pack.code, label: pack.code })) ?? []} />
          ) : <Input label={t('messaging.code')} value={code} onChange={e => edit({ code: e.target.value })} />}
          <Input label={t('messaging.paid')} inputMode="numeric" value={paidMinor} onChange={e => edit({ paidMinor: e.target.value })} />
        </>
      )}
      {['adjustment', 'promotion', 'debit'].includes(kind) && (
        <Input label={t('messaging.units')} type="number" min={1} value={units} onChange={e => edit({ units: e.target.value })} />
      )}
      {['adjustment', 'promotion'].includes(kind) && (
        <Input label={t('messaging.days')} type="number" min={1} value={validDays} onChange={e => edit({ validDays: e.target.value })} />
      )}
      {stale && <p role="alert">{t('messaging.stale')}</p>}
      {drafts[channel] && <Button size="sm" onClick={clear}>{t('messaging.discard')}</Button>}
      <Button variant="primary" size="sm" disabled={stale || !input.success}
        onClick={() => {
          if (input.success) {
            save.mutate(input.data);
          }
        }}>{t('messaging.record')}</Button>
    </fieldset>
  );
}
