import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import {
  deliveryChannel, deliveryRoute, messageRoutes, quoteMessageUsage, type MessageRoute, type MessageTemplate,
  type MessagingCenter, type MessagingPreferences,
} from '@tezaccount/shared';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { messagePrice } from './messaging.queries';

export interface PreferencesProps {
  preferences: MessagingPreferences;
  onChange: (preferences: MessagingPreferences) => void;
}

export function MessagingRoute({ center, preferences, onChange }: PreferencesProps & { center: MessagingCenter }) {
  const { t } = useTranslation('platform');
  const [unavailable, setUnavailable] = useState(false);
  const [units, setUnits] = useState('1');
  const { preferred, fallback } = preferences;
  const names = {
    managed: t('messaging.managed'), personal: t('messaging.personal'), whatsapp: t('integration.channels.whatsapp'),
  };
  const options = messageRoutes.map(value => ({ value, label: names[value] }));
  const route = deliveryRoute(preferences, unavailable);
  const channel = route && deliveryChannel(route);
  const cost = channel && quoteMessageUsage(center.wallets[channel], preferences[channel].postpaid, Number(units), route);

  function choosePreferred(value: MessageRoute | '') {
    onChange({ ...preferences, preferred: value || null, fallback: value && fallback !== value ? fallback : null });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('messaging.preferred')} value={preferred ?? ''} clearable={false}
          options={[{ value: '', label: t('messaging.disabled') }, ...options]}
          onChange={value => choosePreferred(value as MessageRoute | '')} />
        <Select label={t('messaging.fallback')} disabled={!preferred} value={fallback ?? ''} clearable={false}
          options={[{ value: '', label: t('messaging.none') }, ...options.filter(option => option.value !== preferred)]}
          onChange={value => onChange({ ...preferences, fallback: (value || null) as MessageRoute | null })} />
      </div>
      <p className="text-xs text-zinc-600 dark:text-zinc-300">{t('messaging.personalInfo')}</p>
      <section className="space-y-3 rounded-xl border border-zinc-500/20 bg-zinc-500/5 p-4">
        <h3 className="flex items-center gap-2 font-semibold">
          <ShieldCheck aria-hidden className="size-4 text-emerald-600" />{t('messaging.preview')}
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <Input type="number" min={1} max={100000000} label={t('messaging.units')} value={units}
            onChange={e => setUnits(e.target.value)} />
          <label className="flex items-center gap-2 py-2 text-xs">
            <input type="checkbox" checked={unavailable} onChange={e => setUnavailable(e.target.checked)} />
            {t('messaging.unavailable')}
          </label>
        </div>
        <div role="status" className="flex flex-wrap items-center gap-2">
          <ArrowRight className="size-4" aria-hidden />
          <strong>{route ? names[route] : t('messaging.noRoute')}</strong>
          {route && !cost && <span>{t('messaging.noQuote')}</span>}
          {cost && <span>{t('messaging.quote', { credits: -cost.credits, price: messagePrice(center.currency, cost.amountMinor) })}</span>}
        </div>
      </section>
    </div>
  );
}

export function MessagingTemplates({ preferences, onChange }: PreferencesProps) {
  const { t } = useTranslation('platform');
  const [event, setEvent] = useState<MessageTemplate['event']>('invoice');
  const [language, setLanguage] = useState<MessageTemplate['language']>('en');
  const triggers = [
    { value: 'invoice', label: t('messaging.invoice') }, { value: 'receipt', label: t('messaging.receipt') },
    { value: 'balance', label: t('messaging.balance') }, { value: 'overdue', label: t('messaging.overdue') },
    { value: 'order', label: t('messaging.order') }, { value: 'dispatch', label: t('messaging.dispatch') },
    { value: 'claim', label: t('messaging.claim') }, { value: 'warranty', label: t('messaging.warranty') },
    { value: 'custom', label: t('messaging.custom') },
  ];
  const active = preferences.templates.find(template => template.event === event && template.language === language);

  function edit(template?: MessageTemplate) {
    const templates = preferences.templates.filter(item => item !== active);

    onChange({ ...preferences, templates: template ? [...templates, template] : templates });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label={t('messaging.event')} value={event} options={triggers}
          onChange={value => setEvent(value as MessageTemplate['event'])} />
        <Select label={t('messaging.language')} value={language} onChange={value => setLanguage(value as MessageTemplate['language'])}
          options={[{ value: 'en', label: 'English' }, { value: 'roman', label: 'Roman Urdu' }, { value: 'ur', label: 'اردو' }]} />
        <Select label={t('messaging.mode')} value={active?.mode ?? ''} clearable={false}
          onChange={value => edit(value ? { event, language, mode: value as MessageTemplate['mode'], body: active?.body ?? '' } : undefined)}
          options={[
            { value: '', label: t('messaging.disabled') }, { value: 'manual', label: t('messaging.manual') },
            { value: 'automatic', label: t('messaging.automatic') },
          ]} />
      </div>
      {active && (
        <label className="block text-xs font-medium">
          {t('integration.message')}
          <textarea className="mt-1 block w-full rounded-lg border border-zinc-500/30 bg-transparent p-3 text-sm"
            dir={language === 'ur' ? 'rtl' : 'ltr'} rows={4} value={active.body} maxLength={1600}
            onChange={e => edit({ ...active, body: e.target.value })} />
        </label>
      )}
      <p className="text-xs text-zinc-600 dark:text-zinc-300">{t('messaging.templateHelp')}</p>
      <ul className="flex flex-wrap gap-2">
        {preferences.templates.map(template => (
          <li key={template.event + template.language}>
            <button type="button" className="rounded-full border border-zinc-500/20 px-3 py-1 text-xs"
              onClick={() => {
                setEvent(template.event);
                setLanguage(template.language);
              }}>
              {triggers.find(trigger => trigger.value === template.event)?.label} · {template.language}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
