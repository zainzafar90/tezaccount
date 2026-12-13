import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { useDateFormat } from '../../components/ui/date-text';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { DocumentPrintButton } from '../settings/document-print-button';
import { useJournalDetail } from './accounting.queries';

export interface JournalDetailDrawerProps {
  journalId: string | null;
  currencyPrefix: string;
  onClose: () => void;
}

const FOOT_CELL = 'h-12 w-36 whitespace-nowrap px-4 py-2 text-end font-mono-num last:pe-6';

export function JournalDetailDrawer({ journalId, currencyPrefix, onClose }: JournalDetailDrawerProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const dateFormat = useDateFormat();
  const query = useJournalDetail(journalId);
  const data = query.data;
  const totalDebit = data?.lines.reduce((s, l) => s + l.debit, 0) ?? 0;
  const totalCredit = data?.lines.reduce((s, l) => s + l.credit, 0) ?? 0;

  return (
    <SheetDialog
      isOpen={Boolean(journalId)}
      title={data ? t('journal.detailTitle', { voucherNo: data.entry.voucherNo }) : t('journal.detailTitleBare')}
      subtitle={data ? `${formatDisplayDate(data.entry.entryDate, dateFormat)}${data.entry.memo ? ` · ${data.entry.memo}` : ''}` : undefined}
      size="xl"
      onClose={onClose}
    >
      {query.isPending && <p className="py-8 text-center text-sm text-ui-fg-muted">{t('journal.detailLoading')}</p>}
      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={data.entry.status} />
            {data.canPrint && <DocumentPrintButton template="journalTemplate" id={data.entry.id} number={data.entry.voucherNo} />}
            {data.entry.reference && <span className="text-ui-fg-muted">{t('journal.ref', { reference: data.entry.reference })}</span>}
          </div>

          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell className="min-w-56">{t('common:fields.account')}</TableHeaderCell>
                  <TableHeaderCell className="min-w-28">{t('journal.detailDivisionColumn')}</TableHeaderCell>
                  <TableHeaderCell className="min-w-48">{t('common:fields.description')}</TableHeaderCell>
                  <TableHeaderCell align="end" className="w-36">{t('common:fields.debit')}</TableHeaderCell>
                  <TableHeaderCell align="end" className="w-36">{t('common:fields.credit')}</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {data.lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="max-w-72 truncate" title={`${line.accountCode} ${line.accountName}`}>
                      <span className="font-mono-num text-ui-fg-muted">{line.accountCode}</span>{' '}
                      <span className="font-medium text-ui-fg-base">{line.accountName}</span>
                    </TableCell>
                    <TableCell>{line.divisionName}</TableCell>
                    <TableCell className="max-w-64 truncate" title={line.description}>{line.description}</TableCell>
                    <TableCell isNumeric className="w-36 text-ui-fg-base">
                      {line.debit > 0 ? formatDisplayCurrency(line.debit, currencyPrefix) : '—'}
                    </TableCell>
                    <TableCell isNumeric className="w-36 text-ui-fg-base">
                      {line.credit > 0 ? formatDisplayCurrency(line.credit, currencyPrefix) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <tfoot className="border-t border-ui-border-base font-medium text-ui-fg-base">
                <tr>
                  <td colSpan={3} className="h-12 px-4 py-2 ps-6 text-end">{t('journal.totals')}</td>
                  <td className={FOOT_CELL}>{formatDisplayCurrency(totalDebit, currencyPrefix)}</td>
                  <td className={FOOT_CELL}>{formatDisplayCurrency(totalCredit, currencyPrefix)}</td>
                </tr>
              </tfoot>
            </Table>
          </TableContainer>
        </div>
      )}
    </SheetDialog>
  );
}
