import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { MessageSquareText, Plug, ShoppingBag, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { useCanDeliver } from '../../app/review-mode';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { MessagingDrawer } from './messaging-drawer';
import { SmsLog } from './sms-log';
import { ShopifyOrders } from './shopify-orders';
import { IntegrationDrawer } from './integration-drawer';
import { OctalImportDrawer } from './octal-import-drawer';
import { PlatformOverviewCards } from './platform-overview-cards';
import { usePlatformMutations, usePlatformOverview } from './platform.queries';

type PlatformKey = ParseKeys<'platform'>;

const ADDON_LIST = [
  { key: 'addon_analytical', labelKey: 'plan.addons.analytical' },
  { key: 'addon_shopify', labelKey: 'plan.addons.shopify' },
  { key: 'addon_whatsapp', labelKey: 'plan.addons.whatsapp' },
  { key: 'addon_online_payments', labelKey: 'plan.addons.onlinePayments' },
  { key: 'addon_fbr_live', labelKey: 'plan.addons.fbrLive' },
] as const satisfies ReadonlyArray<{ key: string; labelKey: PlatformKey }>;

export function PlatformPage() {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('platform');
  const query = usePlatformOverview();
  const { data: session } = useSessionQuery();
  const canDeliver = useCanDeliver();
  const canConfigure = canDeliver && session?.actorRole === 'owner' && session.isOrgAdmin !== false;
  const canReadSms = canDeliver && hasSessionPermission(session, 'whatsapp_reminders', 'view');
  const canReadOrders = canDeliver && (session?.actorRole === 'owner' || session?.actorRole === 'manager')
    && hasSessionPermission(session, 'shopify_sync', 'view') && hasSessionPermission(session, 'sales_orders', 'view');
  const [drawer, setDrawer] = useState<'none' | 'import' | 'integration' | 'messaging' | 'sms' | 'shopify'>('none');
  const muts = usePlatformMutations(
    (msg, keepOpen) => {
      toast.success(msg);

      if (!keepOpen) {
        setDrawer('none');
      }
    },
    (msg) => toast.error(msg)
  );

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  if (query.isError || !query.data) {
    return (
      <Container>
        <ContainerSection role="alert" className="text-sm text-ui-fg-error">{t('page.loadFailed')}</ContainerSection>
      </Container>
    );
  }

  const d = query.data;

  return (
    <div className="flex flex-col gap-y-2">
      <Container>
        <ContainerHeader
          title={t('page.title')}
          subtitle={t('page.subtitle')}
          actions={
            <>
              {canReadOrders && (
                <Button size="sm" onClick={() => setDrawer('shopify')}>
                  <ShoppingBag className="size-3.5" /> {t('website.orders')}
                </Button>
              )}
              {canConfigure && (
                <Button size="sm" onClick={() => setDrawer('messaging')}>
                  {t('messaging.title')}
                </Button>
              )}
              {canReadSms && (
                <Button size="sm" onClick={() => setDrawer('sms')}>
                  <MessageSquareText className="size-3.5" /> {t('smsLog.title')}
                </Button>
              )}
              {canDeliver && (
                <Button size="sm" onClick={() => setDrawer('integration')}>
                  <Plug className="size-3.5" /> {t('page.connectors')}
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={() => setDrawer('import')}>
                <Upload className="size-3.5" /> {t('page.importer')}
              </Button>
            </>
          }
        />
      </Container>

      <Container>
        <ContainerHeader title={t('plan.title')} subtitle={t('plan.hint')} badge={<Badge color="emerald">{d.subscription.planName}</Badge>} />

        <ContainerSection className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {d.plans.map((plan) => {
            const isActive = plan.code === d.subscription.planCode;

            return (
              <div
                key={plan.code}
                className={cn('flex flex-col rounded-lg p-3 text-sm', isActive ? 'bg-ui-bg-highlight shadow-borders-interactive-with-active' : 'shadow-borders-base')}
              >
                <p className="font-medium text-ui-fg-base">{plan.name}</p>
                <p className="font-mono-num mt-1 text-ui-fg-subtle">
                  {plan.monthlyPrice === 0 ? t('plan.custom') : t('plan.perMonth', { price: formatDisplayCurrency(plan.monthlyPrice, currencyPrefix) })}
                </p>
                <p className="mt-0.5 text-xs text-ui-fg-subtle">{t('plan.limits', {
                  users: t('plan.users', { count: plan.maxUsers }),
                  locations: t('plan.locations', { count: plan.maxLocations }),
                })}</p>
                <div className="mt-auto pt-3">
                  <Button
                    size="xs"
                    variant={isActive ? 'dark' : 'outline'}
                    disabled={isActive || muts.updatePlan.isPending}
                    className="w-full"
                    onClick={() => muts.updatePlan.mutate({ planCode: plan.code, billingCycle: 'monthly' })}
                  >
                    {isActive ? t('plan.current') : t('plan.switch')}
                  </Button>
                </div>
              </div>
            );
          })}
        </ContainerSection>

        <ContainerSection className="flex flex-wrap gap-2">
          {ADDON_LIST.filter(addon => canDeliver || addon.key === 'addon_analytical').map((addon) => {
            const enabled = d.subscription.enabledAddons.includes(addon.key);

            return (
              <button
                key={addon.key}
                type="button"
                aria-pressed={enabled}
                onClick={() => muts.toggleAddon.mutate({ addonKey: addon.key, enabled: !enabled })}
                className={cn(
                  'cursor-pointer rounded-md border px-2.5 py-1.5 text-sm font-medium transition-colors',
                  enabled
                    ? 'border-ui-tag-green-border bg-ui-tag-green-bg text-ui-tag-green-text'
                    : 'border-ui-border-base text-ui-fg-subtle hover:bg-ui-bg-base-hover hover:text-ui-fg-base'
                )}
              >
                {enabled ? '✓ ' : '+ '}{t(addon.labelKey)}
              </button>
            );
          })}
        </ContainerSection>
      </Container>

      <PlatformOverviewCards data={d} currencyPrefix={currencyPrefix} onOpenShopify={canReadOrders ? () => setDrawer('shopify') : undefined} />
      {canReadOrders && drawer === 'shopify' && <ShopifyOrders onClose={() => setDrawer('none')} />}
      {canConfigure && drawer === 'messaging' && <MessagingDrawer onClose={() => setDrawer('none')} />}
      {canReadSms && drawer === 'sms' && <SmsLog onClose={() => setDrawer('none')} />}

      <SheetDialog isOpen={drawer === 'import'} onClose={() => setDrawer('none')} title={t('dialogs.import')}>
        <OctalImportDrawer
          isSubmitting={muts.importData.isPending}
          lastResult={muts.importData.data?.import ?? null}
          onRunImport={(p) => muts.importData.mutate(p)}
        />
      </SheetDialog>

      <SheetDialog isOpen={canDeliver && drawer === 'integration'} onClose={() => setDrawer('none')} title={t('dialogs.integration')}>
        <IntegrationDrawer
          isSubmitting={muts.saveIntegration.isPending}
          onSaveIntegration={(p) => muts.saveIntegration.mutate(p)}
        />
      </SheetDialog>
    </div>
  );
}
