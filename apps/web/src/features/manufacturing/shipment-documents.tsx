import { useTenantQuery } from '../../app/use-tenant-query';
import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';
import { useUrlParam } from '../../app/url-state';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { canViewPurchaseAmounts, hasAnySessionPermission, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { usePrintTemplateLabels } from '../settings/print-template-labels';

interface Documents { rows: Array<{ id: string; number: string; date: string; shipment: string | null; reference: string }>; total: number }

const documents = {
  LC: { path: 'manufacturing/lcs', resource: 'lc_register' },
  LND: { path: 'manufacturing/landed-costs', resource: 'landed_cost_vouchers' },
};

type Kind = keyof typeof documents;

function useOperationPrint() {
  const { t } = useTranslation('common');
  const { data: session } = useSessionQuery();
  const labels = usePrintTemplateLabels();
  const [target, setTarget] = useState<{ kind: Kind; id: string; number: string; org?: string; user?: string }>();
  const org = session?.organization?.id;
  const user = session?.user.id;

  function allowed(kind: Kind) {
    const { resource } = documents[kind];

    return canViewPurchaseAmounts(session)
      && hasSessionPermission(session, resource, 'view') && hasSessionPermission(session, resource, 'print');
  }

  function button(kind: Kind, id: string, number: string) {
    return allowed(kind) && (
      <Button size="xs" variant="outline" aria-label={t('actions.print') + ' ' + number}
        onClick={() => setTarget({ kind, id, number, org, user })}>
        <Printer className="size-3.5" /> {t('actions.print')}
      </Button>
    );
  }

  const preview = target && org === target.org && user === target.user && allowed(target.kind) && (
    <VoucherPdfModal isOpen title={labels.types[target.kind] + ' · ' + target.number}
      filename={target.kind + '-' + target.number.replace(/[^\p{L}\p{N}._-]+/gu, '-')}
      basePdfUrl={'/api/' + documents[target.kind].path + '/' + target.id + '/pdf'}
      documentType={target.kind} onClose={() => setTarget(undefined)} />
  );

  return { button, preview };
}

export function ShipmentDocuments({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation('manufacturing');
  const { data: session } = useSessionQuery();
  const [tab, setTab] = useUrlParam('importTab', '', { push: true });
  const overview = hasAnySessionPermission(session, ['boms', 'assembly_jobs']);
  const kinds = (['LC', 'LND'] as const).filter(kind => hasSessionPermission(session, documents[kind].resource, 'view'));
  const show = kinds.length > 0 && (tab === 'documents' || !overview);

  return (
    <div className="space-y-3">
      {overview && kinds.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={show ? 'outline' : 'dark'} aria-pressed={!show} onClick={() => setTab('')}>
            {t('documents.overview')}
          </Button>
          <Button size="sm" variant={show ? 'dark' : 'outline'} aria-pressed={show} onClick={() => setTab('documents')}>
            {t('documents.title')}
          </Button>
        </div>
      )}
      {show && kinds[0] && <DocumentRegister kinds={kinds} first={kinds[0]} />}
      {!show && overview && children}
    </div>
  );
}

function DocumentRegister({ kinds, first }: { kinds: Kind[]; first: Kind }) {
  const { t } = useTranslation('manufacturing');
  const { types } = usePrintTemplateLabels();
  const { data: session } = useSessionQuery();
  const print = useOperationPrint();
  const list = useUrlPagedList('shipment', 20);
  const [selection, setKind] = useUrlParam('shipmentType', '');
  const [sorting, setSort] = useUrlParam('shipmentSort', 'newest');
  const order = sorting === 'oldest' ? sorting : 'newest';
  const kind = kinds.find(value => value === selection) ?? first;
  const { limit, offset, q = '' } = list.params;
  const params = new URLSearchParams({ q, order, limit: String(limit), offset: String(offset) });
  const path = '/api/manufacturing/shipment-documents/' + kind + '?' + params;
  const matches = list.search.trim() === q;
  const result = useTenantQuery({
    queryKey: [...queryKeys.manufacturingOverview, 'shipments', session?.organization?.id, session?.user.id, path],
    queryFn: ({ signal }) => requestJson<Documents>(path, { signal }),
    retry: false, enabled: matches,
  });

  const data = matches ? result.data : undefined;

  function change(set: (value: string) => void, value: string) {
    set(value);
    list.setPage(0);
  }

  return (
    <Container>
      <ContainerHeader level="h1" title={t('documents.title')} subtitle={t('documents.hint')} />
      <ContainerSection className="grid gap-3 sm:grid-cols-3">
        <Select label={t('documents.type')} value={kind} onChange={value => change(setKind, value)}
          options={kinds.map(value => ({ value, label: types[value] }))} />
        <Input label={t('documents.search')} maxLength={120} value={list.search} onChange={e => list.setSearch(e.target.value)} />
        <Select label={t('documents.order')} value={order} onChange={value => change(setSort, value)}
          options={[{ value: 'newest', label: t('documents.newest') }, { value: 'oldest', label: t('documents.oldest') }]} />
      </ContainerSection>
      {result.isError && matches && (
        <ContainerSection>
          <QueryErrorState title={t('page.loadFailed')} error={result.error} onRetry={() => void result.refetch()} />
        </ContainerSection>
      )}
      {!result.isError && !data && <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('page.loading')}</p>}
      {data && !result.isError && !data.rows.length && (
        <ContainerSection className="flex flex-wrap items-center justify-center gap-3 py-8 text-sm text-ui-fg-subtle">
          <span>{t('documents.empty')}</span>
          <Button size="sm" onClick={() => list.setSearch('')}>{t('documents.reset')}</Button>
        </ContainerSection>
      )}
      {data && !result.isError && data.rows.map(row => (
        <div key={row.id} className="flex items-center gap-3 px-4 py-3 text-sm sm:px-6">
          <div className="min-w-0 flex-1 space-y-0.5 wrap-anywhere">
            <p className="text-ui-fg-base">
              <span className="font-mono-num font-medium">{row.number}</span> <span className="text-ui-fg-subtle">· <DateText value={row.date} /></span>
            </p>
            <p className="text-ui-fg-subtle">{row.reference}</p>
            {row.shipment && <p className="font-mono-num text-ui-fg-subtle">{t('documents.shipment')} · {row.shipment}</p>}
          </div>
          {print.button(kind, row.id, row.number)}
        </div>
      ))}
      {data && !result.isError && (
        <PaginationBar flush page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} />
      )}
      {print.preview}
    </Container>
  );
}
