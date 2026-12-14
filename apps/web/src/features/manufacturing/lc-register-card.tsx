import { HandCoins } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { ManufacturingOverviewDto } from './manufacturing.api';
import { useManufacturingMutations } from './manufacturing.queries';

type LcRow = ManufacturingOverviewDto['lettersOfCredit'][number];

interface LcProps {
  today: string;
  baseCurrency: string;
  cost: (amount: number, currency?: string) => string;
}

export function LcRegisterCard({ rows, ...props }: LcProps & { rows: LcRow[] }) {
  const { t } = useTranslation(['manufacturing', 'common']);
  const [settling, setSettling] = useState<LcRow | null>(null);
  const { cost } = props;

  return (
    <Container className="min-w-0">
      <ContainerHeader title={t('page.lc.heading')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-40">{t('page.lc.columns.lcNumber')}</TableHeaderCell>
              <TableHeaderCell className="min-w-40">{t('common:fields.supplier')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('page.lc.columns.baseAmount')}</TableHeaderCell>
              <TableHeaderCell className="w-28">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {rows.length === 0 && <TableEmptyRow colSpan={5}>{t('page.lc.empty')}</TableEmptyRow>}
            {rows.map((lc) => (
              <TableRow key={lc.id}>
                <TableCell className="font-mono-num">
                  <p className="font-medium text-ui-fg-base">{lc.lcNumber}</p>
                  {lc.shipmentRef && <p>{lc.shipmentRef}</p>}
                </TableCell>
                <TableCell className="max-w-56">
                  <span title={lc.supplierName} className="block truncate">{lc.supplierName}</span>
                </TableCell>
                <TableCell isNumeric>
                  <p className="text-ui-fg-base">{cost(lc.foreignAmount, lc.currencyCode)}</p>
                  <p>{cost(lc.baseAmount)}</p>
                </TableCell>
                <TableCell><StatusBadge status={lc.status} /></TableCell>
                <TableActionsCell>
                  <RowActionMenu groups={[[
                    lc.status !== 'settled' && lc.status !== 'cancelled' && {
                      label: t('page.lc.settle'), icon: <HandCoins />, onClick: () => setSettling(lc),
                    },
                  ]]} />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <LcSettleDialog {...props} lc={settling} onClose={() => setSettling(null)} />
    </Container>
  );
}

function LcSettleDialog({ lc, today, baseCurrency, cost, onClose }: LcProps & { lc: LcRow | null; onClose: () => void }) {
  const { t } = useTranslation(['manufacturing', 'common']);
  const { settleLc } = useManufacturingMutations();
  const [draft, setDraft] = useState<{ id: string; date: string; rate: string } | null>(null);
  const current = lc && draft?.id === lc.id ? draft : null;
  const settledDate = current?.date ?? today;
  const settlementRate = current?.rate ?? (lc ? String(lc.exchangeRate) : '');

  function update(next: { date?: string; rate?: string }) {
    if (lc) {
      setDraft({ id: lc.id, date: next.date ?? settledDate, rate: next.rate ?? settlementRate });
    }
  }

  function close() {
    setDraft(null);
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (!lc) {
      return;
    }

    try {
      const res = await settleLc.mutateAsync({
        id: lc.id,
        body: { settledDate: settledDate || today, settlementRate: settlementRate.trim() },
      });

      toast.success(t('page.toast.lcSettled', { lcNumber: res.lc.lcNumber }));
      close();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog
      isOpen={Boolean(lc)}
      onClose={close}
      title={lc ? t('page.lc.settleTitle', { number: lc.lcNumber }) : t('page.lc.settle')}
      subtitle={t('page.lc.settleEffect')}
      size="md"
    >
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <div className="grid grid-cols-2 gap-3">
          <Input type="date" label={t('page.lc.settleDate')} value={settledDate} onChange={(e) => update({ date: e.target.value })} required />
          <Input label={t('page.lc.settleRate', { from: lc?.currencyCode, to: baseCurrency })} value={settlementRate}
            onChange={(e) => update({ rate: e.target.value })} isMono required />
        </div>
        {lc && (
          <p className="rounded-lg bg-ui-bg-subtle px-3 py-2 font-mono-num text-sm text-ui-fg-subtle">
            {t('page.lc.values', { amount: cost(lc.foreignAmount, lc.currencyCode), base: cost(lc.baseAmount) })}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={close}>{t('common:actions.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={settleLc.isPending}>{t('page.lc.settle')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
