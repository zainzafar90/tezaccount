import { useState } from 'react';
import { useUrlParam } from '../../app/url-state';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ParseKeys } from 'i18next';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { ChequeFormatDialog } from './cheques/cheque-format-dialog';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { MultiSelect } from '../../components/ui/multi-select';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { BankingPillTabs } from './banking-page-header';
import { useBankingMutations } from './banking.queries';
import type { PdcDto } from './banking.types';
import { PdcClearDialog, PdcTable, type PdcTransitionEvent } from './pdc-table';
import { apiErrorMessage } from '../../app/api-error-message';

type BankingKey = ParseKeys<'banking'>;

type DirectionFilter = 'all' | 'PDCR' | 'PDCP';

const PDC_PAGE_SIZE = 25;

const PDC_STATUS_KEYS: Record<string, BankingKey> = {
  received: 'pdc.status.received',
  presented: 'pdc.status.presented',
  cleared: 'pdc.status.cleared',
  returned: 'pdc.status.returned',
  stopped: 'pdc.status.stopped',
  void: 'pdc.status.void',
};

export interface BankingPdcPanelProps {
  pdcs: PdcDto[];
  today: string;
  currencyPrefix: string;
}

export function BankingPdcPanel({ pdcs, today, currencyPrefix }: BankingPdcPanelProps) {
  const { t } = useTranslation(['banking', 'common']);
  const [filter, setFilter] = useState<DirectionFilter>('all');
  const { transitionPdc } = useBankingMutations();
  const session = useSessionQuery().data;
  const modules = useSmartSettings().data?.modules;
  const [preview, setPreview] = useState<PdcDto | 'formats'>();
  const [clearing, setClearing] = useState<PdcDto>();
  const [search, setSearch] = useUrlParam('chequeSearch', '');
  const term = search.trim().toLowerCase();
  const [bankCodes, setBankCodes] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);

  const canPrint = Boolean(modules?.chequePrinting && modules.pdc && session?.organization?.baseCurrency === 'PKR'
    && session.canViewCost !== false && hasSessionPermission(session, 'bank_accounts', 'view')
    && hasSessionPermission(session, 'pdc_payable', 'print') && hasSessionPermission(session, 'pdc_payable', 'view'));
  const banks = new Map(pdcs.map(p => [p.bankAccountCode, p.bankAccountName]));
  const filtered = pdcs.filter(p => (filter === 'all' || p.direction === filter)
    && (bankCodes.length === 0 || bankCodes.includes(p.bankAccountCode))
    && (!term || [p.chequeNumber, p.issuingBankName, p.partyName].some(value => value.toLowerCase().includes(term)))
    && (statuses.length === 0 || statuses.includes(p.status)) && (!from || from <= p.chequeDate) && (!to || to >= p.chequeDate));
  const pageCount = Math.max(1, Math.ceil(filtered.length / PDC_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * PDC_PAGE_SIZE, (safePage + 1) * PDC_PAGE_SIZE);
  const directionTabs = [
    { id: 'all' as const, label: t('banking:pdc.filterAll', { count: pdcs.length }) },
    { id: 'PDCR' as const, label: t('banking:pdc.filterReceived') },
    { id: 'PDCP' as const, label: t('banking:pdc.filterIssued') },
  ];

  function resetsPage<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value);
      setPage(0);
    };
  }

  function statusLabel(value: string): string {
    const key = PDC_STATUS_KEYS[value];

    return key ? t(`banking:${key}`) : value;
  }

  async function handleAction(pdcId: string, event: PdcTransitionEvent) {
    try {
      const res = await transitionPdc.mutateAsync({
        pdcId,
        payload: { event, allocationMode: 'pro_rata' },
      });

      toast.success(t('banking:pdc.marked', { status: statusLabel(res.pdc.status) }));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <>
      <ContainerSection className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BankingPillTabs tabs={directionTabs} active={filter} mode="filter" onChange={resetsPage(setFilter)} />
          {canPrint && <Button size="xs" onClick={() => setPreview('formats')}>{t('banking:printing.formats')}</Button>}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="col-span-2 lg:col-span-1">
            <Input label={t('banking:printing.search')} value={search} maxLength={120} onChange={e => resetsPage(setSearch)(e.target.value)} />
          </div>
          <MultiSelect
            label={t('banking:books.bank')} allLabel={t('banking:printing.all')} clearLabel={t('banking:printing.all')}
            countLabel={(count) => t('common:choices.selectedCount', { count })}
            value={bankCodes} onChange={resetsPage(setBankCodes)}
            options={Array.from(banks, ([value, label]) => ({ value, label }))}
          />
          <MultiSelect
            label={t('common:fields.status')} allLabel={t('banking:printing.all')} clearLabel={t('banking:printing.all')}
            countLabel={(count) => t('common:choices.selectedCount', { count })}
            value={statuses} onChange={resetsPage(setStatuses)}
            options={Object.keys(PDC_STATUS_KEYS).map(value => ({ value, label: statusLabel(value) }))}
          />
          <Input type="date" label={t('banking:printing.from')} value={from} max={to} onChange={e => resetsPage(setFrom)(e.target.value)} />
          <Input type="date" label={t('banking:printing.to')} value={to} min={from} onChange={e => resetsPage(setTo)(e.target.value)} />
        </div>
      </ContainerSection>
      <PdcTable
        rows={pageRows}
        currencyPrefix={currencyPrefix}
        canPrint={canPrint}
        busy={transitionPdc.isPending}
        statusLabel={statusLabel}
        onPrint={setPreview}
        onClear={setClearing}
        onTransition={(pdcId, event) => void handleAction(pdcId, event)}
      />
      <PaginationBar flush page={safePage} pageSize={PDC_PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
      {preview && canPrint && session?.organization && (
        <ChequeFormatDialog
          storageKey={['cheque-formats', session.organization.id, session.user.id].join('/')}
          cheque={preview === 'formats' ? undefined : preview} today={today} onClose={() => setPreview(undefined)}
        />
      )}
      {clearing && (
        <PdcClearDialog cheque={clearing} today={today} currencyPrefix={currencyPrefix} onClose={() => setClearing(undefined)} />
      )}
    </>
  );
}
