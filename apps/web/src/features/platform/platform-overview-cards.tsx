import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DATASET_LABEL_KEYS } from './octal-import-datasets';
import type { PlatformOverviewResponse } from './platform.queries';

type PlatformKey = ParseKeys<'platform'>;

const STATUS_KEYS: Record<string, PlatformKey> = {
  active: 'status.active',
  inactive: 'status.inactive',
  configured: 'status.configured',
  pending: 'status.pending',
  imported: 'status.imported',
  validated: 'status.validated',
  dry_run: 'status.dryRun',
  failed: 'status.failed',
  queued: 'status.queued',
  sent: 'status.sent',
  delivered: 'status.delivered',
};

export interface PlatformOverviewCardsProps {
  data: PlatformOverviewResponse;
  currencyPrefix: string;
  onOpenShopify?: () => void;
}

export function PlatformOverviewCards({ data: d, currencyPrefix, onOpenShopify }: PlatformOverviewCardsProps) {
  const { t } = useTranslation('platform');

  function entityLabel(raw: string): string {
    const key = DATASET_LABEL_KEYS[raw];

    return key ? t(key) : raw;
  }

  function statusLabel(raw: string): string {
    const key = STATUS_KEYS[raw];

    return key ? t(key) : raw;
  }

  return (
    <div className="grid grid-cols-1 gap-2 xl:grid-cols-3">
      <Container className="self-start">
        <ContainerHeader
          title={t('integrations.title')}
          actions={onOpenShopify && <Button size="xs" onClick={onOpenShopify}>{t('website.overview')}</Button>}
        />
        {d.integrations.length === 0 && <EmptyRow>{t('integrations.empty')}</EmptyRow>}
        {d.integrations.map((i) => (
          <OverviewRow
            key={i.id}
            title={i.displayName}
            detail={i.provider + (i.hasWebhookSecret ? ' · ' + t('integrations.hmacReady') : '')}
            status={<StatusDot color={i.enabled ? 'emerald' : 'zinc'}>{statusLabel(i.status)}</StatusDot>}
          />
        ))}
      </Container>

      <Container className="self-start">
        <ContainerHeader title={t('history.title')} />
        {d.importBatches.length === 0 && <EmptyRow>{t('history.empty')}</EmptyRow>}
        {d.importBatches.map((b) => (
          <OverviewRow
            key={b.id}
            title={entityLabel(b.entityType)}
            detail={t('history.rows', { imported: b.importedRows, count: b.totalRows })}
            status={<StatusDot color={b.status === 'imported' ? 'emerald' : 'sky'}>{statusLabel(b.status)}</StatusDot>}
          />
        ))}
      </Container>

      <Container className="self-start">
        <ContainerHeader title={t('portal.title')} />
        {d.portalPayments.map((p) => (
          <OverviewRow
            key={p.id}
            title={p.customerName}
            detail={p.referenceNo}
            status={<span className="font-mono-num text-sm font-medium text-ui-fg-base">{formatDisplayCurrency(p.amount, currencyPrefix)}</span>}
          />
        ))}
        {d.outboundMessages.slice(0, 5).map((m) => (
          <OverviewRow
            key={m.id}
            title={m.recipient}
            detail={m.channel.toUpperCase()}
            status={<StatusDot color="sky">{statusLabel(m.status)}</StatusDot>}
          />
        ))}
        {d.portalPayments.length === 0 && d.outboundMessages.length === 0 && <EmptyRow>{t('portal.empty')}</EmptyRow>}
      </Container>
    </div>
  );
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="px-6 py-8 text-center text-sm text-ui-fg-muted">{children}</p>;
}

function OverviewRow({ title, detail, status }: { title: string; detail: string; status: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-6">
      <div className="min-w-0">
        <p className="truncate font-medium text-ui-fg-base" title={title}>{title}</p>
        <p className="truncate text-ui-fg-subtle" title={detail}>{detail}</p>
      </div>
      <div className="shrink-0">{status}</div>
    </div>
  );
}
