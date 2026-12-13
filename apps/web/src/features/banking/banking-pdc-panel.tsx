import { useState } from 'react';
import { Ban, CheckCircle2, Printer, Send, ShieldAlert, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ParseKeys } from 'i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useUrlParam } from '../../app/url-state';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { useBankingMutations } from './banking.queries';
import type { PdcDto } from './banking.types';
import { ChequeFormatDialog } from './cheques/cheque-format-dialog';
import { PdcClearDialog } from './pdc-clear-dialog';

type BankingKey = ParseKeys<'banking'>;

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
  const [filter, setFilter] = useState<'all' | 'PDCR' | 'PDCP'>('all');
  const { transitionPdc } = useBankingMutations();
  const session = useSessionQuery().data;
  const modules = useSmartSettings().data?.modules;
  const [preview, setPreview] = useState<PdcDto | 'formats'>();
  const [clearing, setClearing] = useState<PdcDto>();
  const [search, setSearch] = useUrlParam('chequeSearch', '');
  const term = search.trim().toLowerCase();
  const [bank, setBank] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const canPrint = modules?.chequePrinting && modules.pdc && session?.organization?.baseCurrency === 'PKR'
    && session.canViewCost !== false && hasSessionPermission(session, 'bank_accounts', 'view')
    && hasSessionPermission(session, 'pdc_payable', 'print') && hasSessionPermission(session, 'pdc_payable', 'view');
  const banks = new Map(pdcs.map(p => [p.bankAccountCode, p.bankAccountName]));
  const filtered = pdcs.filter(p => (filter === 'all' || p.direction === filter) && (!bank || bank === p.bankAccountCode)
    && (!term || [p.chequeNumber, p.issuingBankName, p.partyName].some(value => value.toLowerCase().includes(term)))
    && (!status || status === p.status) && (!from || from <= p.chequeDate) && (!to || to >= p.chequeDate));

  function statusLabel(st: string): string {
    const key = PDC_STATUS_KEYS[st];

    return key ? t(`banking:${key}`) : st;
  }

  async function handleAction(pdcId: string, event: 'PRESENT' | 'BOUNCE' | 'STOP' | 'VOID') {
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {([
          { id: 'all', label: t('banking:pdc.filterAll', { count: pdcs.length }) },
          { id: 'PDCR', label: t('banking:pdc.filterReceived') },
          { id: 'PDCP', label: t('banking:pdc.filterIssued') },
        ] as const).map((tab) => (
          <Button key={tab.id} size="xs" variant={filter === tab.id ? 'dark' : 'outline'} onClick={() => setFilter(tab.id)}>
            {tab.label}
          </Button>
        ))}
        {canPrint && (
          <Button size="xs" className="ms-auto" onClick={() => setPreview('formats')}>{t('banking:printing.formats')}</Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input label={t('banking:printing.search')} value={search} maxLength={120} onChange={e => setSearch(e.target.value)} />
        <Select label={t('banking:books.bank')} value={bank} onChange={setBank} options={[
          { value: '', label: t('banking:printing.all') }, ...Array.from(banks, ([value, label]) => ({ value, label })),
        ]} />
        <Select label={t('common:fields.status')} value={status} onChange={setStatus} options={[
          { value: '', label: t('banking:printing.all') }, ...Object.keys(PDC_STATUS_KEYS).map(value => ({ value, label: statusLabel(value) })),
        ]} />
        <Input type="date" label={t('banking:printing.from')} value={from} max={to} onChange={e => setFrom(e.target.value)} />
        <Input type="date" label={t('banking:printing.to')} value={to} min={from} onChange={e => setTo(e.target.value)} />
      </div>
      {preview && canPrint && session?.organization && (
        <ChequeFormatDialog
          storageKey={['cheque-formats', session.organization.id, session.user.id].join('/')}
          cheque={preview === 'formats' ? undefined : preview} today={today} onClose={() => setPreview(undefined)}
        />
      )}
      {clearing && (
        <PdcClearDialog cheque={clearing} today={today} currencyPrefix={currencyPrefix} onClose={() => setClearing(undefined)} />
      )}
      <TableContainer>
        <table className="w-full min-w-[740px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '26%' }} />
            <col style={{ width: '22%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: 84 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('banking:pdc.typeCheque')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('banking:pdc.party')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('banking:pdc.depositDate')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('common:fields.amount')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {t('banking:pdc.empty')}
                </td>
              </tr>
            ) : (
              filtered.map((pdc) => {
                const items: ActionMenuItem[] = [];

                if (pdc.status === 'received' || pdc.status === 'returned') {
                  items.push(
                    { label: t('banking:pdc.present'), icon: <Send />, disabled: transitionPdc.isPending, onClick: () => void handleAction(pdc.id, 'PRESENT') },
                    { label: t('banking:pdc.stop'), icon: <ShieldAlert />, disabled: transitionPdc.isPending, separatorBefore: true, onClick: () => void handleAction(pdc.id, 'STOP') },
                    { label: t('common:actions.void'), icon: <Ban />, danger: true, disabled: transitionPdc.isPending, onClick: () => void handleAction(pdc.id, 'VOID') }
                  );
                } else if (pdc.status === 'presented') {
                  items.push(
                    { label: t('banking:pdc.clearPost'), icon: <CheckCircle2 />, disabled: transitionPdc.isPending, onClick: () => setClearing(pdc) },
                    { label: t('banking:pdc.bounce'), icon: <XCircle />, danger: true, disabled: transitionPdc.isPending, separatorBefore: true, onClick: () => void handleAction(pdc.id, 'BOUNCE') },
                    { label: t('banking:pdc.stop'), icon: <ShieldAlert />, disabled: transitionPdc.isPending, onClick: () => void handleAction(pdc.id, 'STOP') }
                  );
                }

                return (
                  <tr key={pdc.id}>
                    <td className="px-3.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <Badge color={pdc.direction === 'PDCR' ? 'emerald' : 'amber'}>
                          {pdc.direction === 'PDCR' ? t('banking:pdc.received') : t('banking:pdc.issued')}
                        </Badge>
                        <span className="font-mono-num truncate font-medium text-[var(--ui-fg-base)]">{pdc.chequeNumber}</span>
                      </div>
                      <p className="truncate text-xs text-[var(--ui-fg-muted)]">{pdc.issuingBankName} · {pdc.chequeDate}</p>
                    </td>
                    <td className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]" title={pdc.partyName}>{pdc.partyName}</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">{pdc.depositDate}</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">
                      {formatDisplayCurrency(pdc.amount, currencyPrefix)}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={pdc.status} /></td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        {canPrint && pdc.printable && (
                          <button
                            type="button"
                            disabled={transitionPdc.isPending}
                            aria-label={t('banking:printing.print')}
                            title={t('banking:printing.print')}
                            onClick={() => setPreview(pdc)}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)] disabled:opacity-45"
                          >
                            <Printer className="size-3.5" />
                          </button>
                        )}
                        <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${pdc.chequeNumber}`} items={items} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>
    </div>
  );
}
