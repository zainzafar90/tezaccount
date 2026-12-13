import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messagingPreferencesSchema, type MessageChannel, type MessagingPreferences } from '@tezaccount/shared';
import { Button } from '../../components/ui/button';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { MessageAdmin } from './message-admin';
import { CreditActivity, MessageWalletPanel } from './message-wallet';
import { MessagingRoute, MessagingTemplates } from './messaging-routing';
import { useMessageCenter, useMessageUpdate } from './messaging.queries';

type Tab = 'routing' | 'templates' | 'credits' | 'history' | 'admin';

interface Draft {
  version: number;
  preferences: MessagingPreferences;
}

export function MessagingDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('platform');
  const query = useMessageCenter();
  const [tab, setTab] = useState<Tab>('routing');
  const [channel, setChannel] = useState<MessageChannel>('sms');
  const [draft, setDraft] = useState<Draft>();
  const update = useMessageUpdate('preferences', () => setDraft(undefined));
  const center = query.data;
  const stale = draft && draft.version !== center?.version;
  const preferences = draft?.preferences ?? center?.preferences;
  const valid = preferences && messagingPreferencesSchema.safeParse(preferences).success;
  const tabs: { value: Tab; label: string }[] = [
    { value: 'routing', label: t('messaging.routes') },
    { value: 'templates', label: t('messaging.templates') },
    { value: 'credits', label: t('messaging.packages') },
    { value: 'history', label: t('messaging.history') },
    { value: 'admin', label: t('messaging.admin') },
  ];

  function change(next: MessagingPreferences) {
    if (center) {
      setDraft({ version: draft?.version ?? center.version, preferences: next });
    }
  }

  return (
    <SheetDialog isOpen size="xl" title={t('messaging.title')} subtitle={t('messaging.notice')}
      onClose={() => {
        if (!update.isPending) {
          onClose();
        }
      }}>
      {query.isPending && <p role="status">{t('smsLog.loading')}</p>}
      {query.isError && <QueryErrorState title={t('messaging.failed')} error={query.error} onRetry={() => void query.refetch()} />}
      {!query.isError && center && preferences && (
        <fieldset disabled={update.isPending} className="min-w-0 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {tabs.filter(item => item.value !== 'admin' || center.billingAdmin).map(item => (
              <Button size="sm" key={item.value} aria-pressed={tab === item.value} disabled={item.value === 'admin' && !!draft}
                variant={tab === item.value ? 'dark' : 'outline'} onClick={() => setTab(item.value)}>{item.label}</Button>
            ))}
          </div>
          {['credits', 'history', 'admin'].includes(tab) && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-ui-bg-subtle p-1">
              {(['sms', 'whatsapp'] as const).map(value => (
                <Button size="sm" key={value} variant={channel === value ? 'outline' : 'ghost'}
                  aria-pressed={channel === value} onClick={() => setChannel(value)}>
                  {value === 'sms' ? t('integration.channels.sms') : t('integration.channels.whatsapp')}
                </Button>
              ))}
            </div>
          )}
          {tab === 'routing' && <MessagingRoute center={center} preferences={preferences} onChange={change} />}
          {tab === 'templates' && <MessagingTemplates preferences={preferences} onChange={change} />}
          {tab === 'credits' && (
            <MessageWalletPanel center={center} channel={channel} preferences={preferences} onChange={change} />
          )}
          {tab === 'history' && <CreditActivity channel={channel} />}
          {tab === 'admin' && center.billingAdmin && <MessageAdmin center={center} channel={channel} />}
          {stale && <p role="alert">{t('messaging.stale')}</p>}
          {draft && !valid && <p role="alert">{t('messaging.invalid')}</p>}
          {draft && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-ui-border-base pt-3">
              <Button size="sm" onClick={() => setDraft(undefined)}>{t('messaging.discard')}</Button>
              <Button size="sm" variant="primary" disabled={!valid || !!stale} onClick={() => update.mutate(draft)}>
                {t('messaging.save')}
              </Button>
            </div>
          )}
        </fieldset>
      )}
    </SheetDialog>
  );
}
