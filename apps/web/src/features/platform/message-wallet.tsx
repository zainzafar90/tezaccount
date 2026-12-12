import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MessageChannel, MessagingCenter } from '@tezaccount/shared';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import type { PreferencesProps } from './messaging-routing';
import { messagePrice, useMessageHistory } from './messaging.queries';

interface WalletProps extends PreferencesProps {
  center: MessagingCenter;
  channel: MessageChannel;
}

export function MessageWalletPanel({ channel, center, preferences, onChange }: WalletProps) {
  const { t } = useTranslation('platform');
  const prefs = preferences[channel];
  const wallet = center.wallets[channel];
  const { terms, expiring, held, balance } = wallet;
  const packages = terms?.packages.map(pack => ({
    value: pack.code, label: pack.code + ' · ' + t('messaging.packageLabel', {
      units: pack.credits, price: messagePrice(terms.currency, pack.priceMinor), days: pack.validDays,
    }),
  })) ?? [];
  const missing = prefs.automaticPack && !packages.some(pack => pack.value === prefs.automaticPack);

  function change(values: Partial<typeof prefs>) {
    onChange({ ...preferences, [channel]: { ...prefs, ...values } });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-xl border border-zinc-500/20 bg-zinc-500/5 p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium">{t('messaging.available')}</p>
          <strong className="font-mono-num text-2xl">{balance}</strong>
          <p className="text-xs">{t('messaging.holds', { units: held })}</p>
        </div>
        <div className="space-y-2 text-xs">
          {terms && <p>{t('messaging.allowanceLabel', { units: terms.monthly, months: terms.rolloverMonths })}</p>}
          {wallet.low && <p className="font-medium text-amber-800 dark:text-amber-300">{t('messaging.low')}</p>}
          {wallet.suggestedPack && <p>{t('messaging.suggested', { pack: wallet.suggestedPack })}</p>}
          {(wallet.postpaidHeld > 0 || terms?.postpaid) && <p>{t('messaging.period')}</p>}
          {terms?.postpaid && <p>{t('messaging.postpaidUsage', { used: wallet.postpaidUsed, held: wallet.postpaidHeld,
            limit: terms.postpaid.monthlyLimit, price: messagePrice(terms.currency, terms.postpaid.unitPriceMinor) })}</p>}
        </div>
      </div>
      {!!expiring.length && (
        <details className="rounded-lg border border-zinc-500/20 p-3 text-xs">
          <summary>{t('messaging.expiry')}</summary>
          {expiring.map(row => <p className="mt-2" key={row.expiresOn}>{row.expiresOn} · {row.units}</p>)}
        </details>
      )}
      {!terms && <p className="text-xs">{t('messaging.awaitingTerms')}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input type="number" min={0} max={100000000} label={t('messaging.threshold')} value={prefs.threshold}
          onChange={e => change({ threshold: Number(e.target.value) })} />
        <Select label={t('messaging.automaticPack')} value={prefs.automaticPack ?? ''} clearable={false}
          options={[{ value: '', label: t('messaging.disabled') }, ...packages]}
          onChange={value => change({ automaticPack: value || null })} />
      </div>
      {missing && (
        <button className="underline" type="button" onClick={() => change({ automaticPack: null })}>
          {t('messaging.removeMissing')}
        </button>
      )}
      {(terms?.postpaid || prefs.postpaid) && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={prefs.postpaid} onChange={e => change({ postpaid: e.target.checked })} />
          {t('messaging.postpaid')}
        </label>
      )}
      <p className="text-xs text-zinc-600 dark:text-zinc-300">{t('messaging.fundingHelp')}</p>
      {packages.map(pack => <p className="break-words rounded-lg border border-zinc-500/20 p-3 text-xs" key={pack.value}>{pack.label}</p>)}
    </div>
  );
}

export function CreditActivity({ channel }: { channel: MessageChannel }) {
  const { t } = useTranslation('platform');
  const [pages, setPages] = useState({ sms: 0, whatsapp: 0 });
  const page = pages[channel];
  const query = useMessageHistory(channel, page);
  const labels = {
    allowance: t('messaging.allowance'), prepaid: t('messaging.prepaid'), promotion: t('messaging.promotion'),
    adjustment: t('messaging.adjustment'), debit: t('messaging.debit'), hold: t('messaging.reserved'),
    delivered: t('status.delivered'), failed: t('status.failed'),
  };
  const routes = { managed: t('messaging.managed'), personal: t('messaging.personal'), whatsapp: t('integration.channels.whatsapp') };

  if (query.isError) {
    return <QueryErrorState title={t('messaging.failed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (!query.data) {
    return <p role="status">{t('smsLog.loading')}</p>;
  }

  return (
    <div className="space-y-2">
      {!query.data.rows.length && <p>{t('messaging.noHistory')}</p>}
      <ul className="divide-y divide-zinc-500/20">
        {query.data.rows.map(row => (
          <li key={row.id} className="flex flex-wrap justify-between gap-2 py-3 text-xs">
            <div className="min-w-0">
              <p className="font-semibold">{labels[row.outcome ?? row.kind]} {row.route && ' · ' + routes[row.route]}</p>
              <p className="break-all">{row.date}{row.resolvedOn && ' → ' + row.resolvedOn} · {row.reference}</p>
              {row.expiresOn && <p>{t('messaging.expires', { date: row.expiresOn })}</p>}
            </div>
            <div className="font-mono-num text-end">
              <p>{t('messaging.entry', { units: row.units, credits: row.credits, postpaid: row.postpaid })}</p>
              <p>{messagePrice(row.currency, row.amountMinor)}</p>
            </div>
          </li>
        ))}
      </ul>
      <PaginationBar page={page} pageSize={25} total={query.data.total}
        onPageChange={value => setPages({ ...pages, [channel]: value })} />
    </div>
  );
}
