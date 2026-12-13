import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { requestJson } from '../../app/http-client';
import { StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { apiErrorMessage } from '../../app/api-error-message';

interface ChequeBookDto {
  id: string;
  bankCode: string;
  bankName: string;
  bookNumber: string;
  prefix: string;
  startNumber: number;
  endNumber: number;
  nextNumber: number;
  lowLeafAlert: number;
  remainingLeaves: number;
}

export interface ChequeBooksPanelProps {
  bankAccounts: Array<{ code: string; name: string }>;
}

const CHEQUE_BOOKS_KEY = ['banking-cheque-books'] as const;

export function ChequeBooksPanel({ bankAccounts }: ChequeBooksPanelProps) {
  const { t } = useTranslation(['banking', 'common']);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [bankCode, setBankCode] = useState(bankAccounts[0]?.code ?? '');
  const [bookNumber, setBookNumber] = useState('');
  const [prefix, setPrefix] = useState('');
  const [startNumber, setStartNumber] = useState('100001');
  const [endNumber, setEndNumber] = useState('100050');

  const query = useQuery({
    queryKey: CHEQUE_BOOKS_KEY,
    queryFn: () => requestJson<{ chequeBooks: ChequeBookDto[] }>('/api/banking/cheque-books'),
  });

  const createMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      requestJson<{ ok: boolean }>('/api/banking/cheque-books', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: CHEQUE_BOOKS_KEY }),
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      await createMut.mutateAsync({
        bankAccountCode: bankCode || bankAccounts[0]?.code,
        bookNumber: bookNumber.trim(),
        prefix: prefix.trim(),
        startNumber: Number(startNumber),
        endNumber: Number(endNumber),
        lowLeafAlert: 5,
      });
      toast.success(t('banking:books.created', { bookNumber }));
      setBookNumber('');
      setPrefix('');
      setOpen(false);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  const books = query.data?.chequeBooks ?? [];

  return (
    <>
      <ContainerSection className="flex items-center justify-between gap-2 py-3">
        <h2 className="text-sm font-medium text-ui-fg-base">{t('banking:books.title', { count: books.length })}</h2>
        <Button size="xs" variant="outline" onClick={() => setOpen(true)} disabled={bankAccounts.length === 0}>
          <Plus className="size-3.5" /> {t('banking:books.new')}
        </Button>
      </ContainerSection>

      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="max-w-0 min-w-56">{t('banking:books.bank')}</TableHeaderCell>
              <TableHeaderCell className="w-40">{t('banking:books.bookNo')}</TableHeaderCell>
              <TableHeaderCell className="w-56">{t('banking:books.leafRange')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('banking:books.nextLeaf')}</TableHeaderCell>
              <TableHeaderCell className="w-36">{t('banking:books.remaining')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {books.length === 0 && <TableEmptyRow colSpan={5}>{t('banking:books.empty')}</TableEmptyRow>}
            {books.map((b) => (
              <TableRow key={b.id}>
                <TableCell className="max-w-0 min-w-56 font-medium text-ui-fg-base">
                  <div className="truncate" title={b.bankName}>
                    <span className="font-mono-num text-ui-fg-muted">{b.bankCode}</span> {b.bankName}
                  </div>
                </TableCell>
                <TableCell className="w-40 font-mono-num">
                  <div className="max-w-28 truncate" title={b.bookNumber}>{b.bookNumber}</div>
                </TableCell>
                <TableCell className="w-56 font-mono-num whitespace-nowrap">{b.prefix}{b.startNumber} – {b.prefix}{b.endNumber}</TableCell>
                <TableCell isNumeric className="w-36">{b.prefix}{b.nextNumber}</TableCell>
                <TableCell className="w-36">
                  <StatusDot color={b.remainingLeaves <= b.lowLeafAlert ? 'amber' : 'emerald'}>
                    {t('banking:books.leaves', { count: b.remainingLeaves })}
                  </StatusDot>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <SheetDialog isOpen={open} onClose={() => setOpen(false)} title={t('banking:books.dialogTitle')} size="md">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <Select
            label={t('banking:books.bankAccount')}
            value={bankCode || bankAccounts[0]?.code || ''}
            onChange={setBankCode}
            options={bankAccounts.map((a) => ({ value: a.code, label: `${a.code} · ${a.name}` }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('banking:books.bookNumber')} value={bookNumber} onChange={(e) => setBookNumber(e.target.value)} placeholder="MBL-2026-01" required />
            <Input label={t('banking:books.prefix')} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="CHQ-" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('banking:books.startLeaf')} type="number" min={1} isMono value={startNumber} onChange={(e) => setStartNumber(e.target.value)} required />
            <Input label={t('banking:books.endLeaf')} type="number" min={1} isMono value={endNumber} onChange={(e) => setEndNumber(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" disabled={createMut.isPending}>{t('banking:books.save')}</Button>
          </div>
        </form>
      </SheetDialog>
    </>
  );
}
