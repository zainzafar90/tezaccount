import { Ban, CheckCircle2, Printer, Send, Undo2, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge, StatusDot, type BadgeColor } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { DatePicker } from '../../components/ui/date-picker';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { BankTable, type BankColumn } from './bank-activity-table';
import { useBankingMutations } from './banking.queries';
import type { PdcDto } from './banking.types';

export type PdcTransitionEvent = 'PRESENT' | 'BOUNCE' | 'STOP' | 'VOID';

const PDC_STATUS_COLORS: Record<string, BadgeColor> = {
  received: 'zinc',
  presented: 'amber',
  cleared: 'emerald',
  returned: 'rose',
  stopped: 'rose',
  void: 'zinc',
};

export interface PdcTableProps {
  rows: PdcDto[];
  currencyPrefix: string;
  canPrint: boolean;
  busy: boolean;
  statusLabel: (status: string) => string;
  onPrint: (pdc: PdcDto) => void;
  onClear: (pdc: PdcDto) => void;
  onTransition: (pdcId: string, event: PdcTransitionEvent) => void;
}

export function PdcTable({ rows, currencyPrefix, canPrint, busy, statusLabel, onPrint, onClear, onTransition }: PdcTableProps) {
  const { t } = useTranslation(['banking', 'common']);

  function rowActions(pdc: PdcDto) {
    const open = pdc.status === 'received' || pdc.status === 'returned';
    const presented = pdc.status === 'presented';

    return [
      [
        canPrint && pdc.printable && { label: t('banking:printing.print'), icon: <Printer />, disabled: busy, onClick: () => onPrint(pdc) },
        presented && { label: t('banking:pdc.clearPost'), icon: <CheckCircle2 />, disabled: busy, onClick: () => onClear(pdc) },
      ],
      [
        open && { label: t('banking:pdc.present'), icon: <Send />, disabled: busy, onClick: () => onTransition(pdc.id, 'PRESENT') },
        presented && { label: t('banking:pdc.bounce'), icon: <Undo2 />, disabled: busy, onClick: () => onTransition(pdc.id, 'BOUNCE') },
      ],
      [
        (open || presented) && { label: t('banking:pdc.stop'), icon: <Ban />, danger: true, disabled: busy, onClick: () => onTransition(pdc.id, 'STOP') },
        open && { label: t('common:actions.void'), icon: <XCircle />, danger: true, disabled: busy, onClick: () => onTransition(pdc.id, 'VOID') },
      ],
    ];
  }

  const columns: Array<BankColumn<PdcDto>> = [
    {
      header: t('banking:drawer.chequeNumber'),
      width: 'w-40',
      className: 'font-mono-num font-medium text-ui-fg-base',
      cell: (p) => <div className="max-w-28 truncate" title={p.chequeNumber}>{p.chequeNumber}</div>,
    },
    {
      header: t('common:fields.type'),
      width: 'w-28',
      cell: (p) => (
        <Badge color={p.direction === 'PDCR' ? 'emerald' : 'amber'}>
          {p.direction === 'PDCR' ? t('banking:pdc.received') : t('banking:pdc.issued')}
        </Badge>
      ),
    },
    {
      header: t('banking:pdc.party'),
      width: 'max-w-0 min-w-40',
      className: 'text-ui-fg-base',
      cell: (p) => <div className="truncate" title={p.partyName}>{p.partyName}</div>,
    },
    {
      header: t('banking:drawer.issuingBank'),
      width: 'w-36',
      cell: (p) => <div className="max-w-28 truncate" title={p.issuingBankName}>{p.issuingBankName}</div>,
    },
    { header: t('banking:drawer.chequeDate'), width: 'w-32', className: 'font-mono-num whitespace-nowrap', cell: (p) => <DateText value={p.chequeDate} /> },
    { header: t('banking:pdc.depositDate'), width: 'w-32', className: 'font-mono-num whitespace-nowrap', cell: (p) => <DateText value={p.depositDate} /> },
    {
      header: t('common:fields.amount'),
      width: 'w-40',
      align: 'end',
      className: 'font-medium text-ui-fg-base',
      cell: (p) => formatDisplayCurrency(p.amount, currencyPrefix),
    },
    {
      header: t('common:fields.status'),
      width: 'w-32',
      cell: (p) => <StatusDot color={PDC_STATUS_COLORS[p.status] ?? 'zinc'}>{statusLabel(p.status)}</StatusDot>,
    },
  ];

  return (
    <BankTable
      rows={rows}
      columns={columns}
      empty={t('banking:pdc.empty')}
      actions={(pdc) => <RowActionMenu groups={rowActions(pdc)} />}
    />
  );
}

interface ClearProps {
  cheque: PdcDto;
  today: string;
  currencyPrefix: string;
  onClose: () => void;
}

export function PdcClearDialog({ cheque, today, currencyPrefix, onClose }: ClearProps) {
  const { t } = useTranslation(['banking', 'common']);
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const { transitionPdc } = useBankingMutations();
  const valid = date >= cheque.chequeDate && date <= today;

  async function clear() {
    if (!valid || submitting.current) {
      return;
    }

    submitting.current = true;
    setError('');

    try {
      const result = await transitionPdc.mutateAsync({
        pdcId: cheque.id,
        payload: { event: 'CLEAR', actionDate: date, allocationMode: 'pro_rata' },
      });

      toast.success(t('banking:pdc.clearedPosted', { voucherNo: result.pdc.settlementVoucherNo }));
      onClose();
    } catch (cause) {
      submitting.current = false;
      setError(apiErrorMessage(cause));
    }
  }

  function cancel() {
    if (!submitting.current) {
      onClose();
    }
  }

  return (
    <SheetDialog isOpen size="md" title={t('banking:pdc.clearPost')} onClose={cancel}>
      <div className="space-y-4 text-sm">
        <p className="break-words">{cheque.partyName} · {cheque.issuingBankName} · {cheque.chequeNumber}</p>
        <p className="font-mono-num text-lg font-semibold">{formatDisplayCurrency(cheque.amount, currencyPrefix)}</p>
        {cheque.chequeDate > today && <p role="alert">{t('banking:pdc.future', { date: cheque.chequeDate })}</p>}
        <DatePicker required label={t('banking:pdc.clearDate')} value={date} min={cheque.chequeDate} max={today}
          disabled={transitionPdc.isPending} onChange={value => {
            setDate(value);
            setError('');
          }}
        />
        {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={transitionPdc.isPending} onClick={cancel}>{t('common:actions.cancel')}</Button>
          <Button disabled={!valid || transitionPdc.isPending} onClick={() => void clear()}>{t('banking:pdc.clearPost')}</Button>
        </div>
      </div>
    </SheetDialog>
  );
}
