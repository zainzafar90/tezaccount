import { Ban, CheckCircle2, Printer, Send, Undo2, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge, StatusDot, type BadgeColor } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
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

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="w-40">{t('banking:drawer.chequeNumber')}</TableHeaderCell>
            <TableHeaderCell className="w-28">{t('common:fields.type')}</TableHeaderCell>
            <TableHeaderCell className="max-w-0 min-w-40">{t('banking:pdc.party')}</TableHeaderCell>
            <TableHeaderCell className="w-36">{t('banking:drawer.issuingBank')}</TableHeaderCell>
            <TableHeaderCell className="w-32">{t('banking:drawer.chequeDate')}</TableHeaderCell>
            <TableHeaderCell className="w-32">{t('banking:pdc.depositDate')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('common:fields.amount')}</TableHeaderCell>
            <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={9}>{t('banking:pdc.empty')}</TableEmptyRow>}
          {rows.map((pdc) => (
            <TableRow key={pdc.id}>
              <TableCell className="w-40 font-mono-num font-medium text-ui-fg-base">
                <div className="max-w-28 truncate" title={pdc.chequeNumber}>{pdc.chequeNumber}</div>
              </TableCell>
              <TableCell className="w-28">
                <Badge color={pdc.direction === 'PDCR' ? 'emerald' : 'amber'}>
                  {pdc.direction === 'PDCR' ? t('banking:pdc.received') : t('banking:pdc.issued')}
                </Badge>
              </TableCell>
              <TableCell className="max-w-0 min-w-40 text-ui-fg-base">
                <div className="truncate" title={pdc.partyName}>{pdc.partyName}</div>
              </TableCell>
              <TableCell className="w-36">
                <div className="max-w-28 truncate" title={pdc.issuingBankName}>{pdc.issuingBankName}</div>
              </TableCell>
              <TableCell className="w-32 font-mono-num whitespace-nowrap"><DateText value={pdc.chequeDate} /></TableCell>
              <TableCell className="w-32 font-mono-num whitespace-nowrap"><DateText value={pdc.depositDate} /></TableCell>
              <TableCell isNumeric className="w-40 font-medium text-ui-fg-base">{formatDisplayCurrency(pdc.amount, currencyPrefix)}</TableCell>
              <TableCell className="w-32">
                <StatusDot color={PDC_STATUS_COLORS[pdc.status] ?? 'zinc'}>{statusLabel(pdc.status)}</StatusDot>
              </TableCell>
              <TableActionsCell>
                <RowActionMenu groups={rowActions(pdc)} />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
