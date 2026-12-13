import { Archive, ArchiveRestore } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table,
  TableActionsCell,
  TableActionsHeaderCell,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { TaxOverviewDto } from './tax.api';
import { useTaxMutations } from './tax.queries';

type TaxRate = TaxOverviewDto['rates'][number];

export function TaxRatesPanel({ rates }: { rates: TaxRate[] }) {
  const { t } = useTranslation(['tax', 'common']);
  const { updateRate } = useTaxMutations();

  async function handleToggleRate(id: string, status: string) {
    const next = status === 'active' ? 'inactive' : 'active';

    try {
      await updateRate.mutateAsync({ id, payload: { status: next } });
      toast.success(next === 'active' ? t('page.rateActivated') : t('page.rateArchived'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <Container>
      <ContainerHeader title={t('page.ratesTitle')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-28 min-w-28">{t('common:fields.type')}</TableHeaderCell>
              <TableHeaderCell className="w-32 min-w-32">{t('common:fields.code')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('common:fields.name')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28 min-w-28">{t('page.columns.rate')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28 min-w-28">{t('page.columns.nonFiler')}</TableHeaderCell>
              <TableHeaderCell className="w-32 min-w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {rates.length === 0 && <TableEmptyRow colSpan={7}>{t('page.emptyRates')}</TableEmptyRow>}
            {rates.map((rate) => (
              <TableRow key={rate.id}>
                <TableCell><Badge color="zinc">{rate.taxType}</Badge></TableCell>
                <TableCell className="font-mono-num font-medium text-ui-fg-base">{rate.code}</TableCell>
                <TableCell className="min-w-48">
                  <div className="w-0 min-w-full truncate text-ui-fg-base" title={rate.name}>{rate.name}</div>
                </TableCell>
                <TableCell isNumeric>{rate.ratePct}%</TableCell>
                <TableCell isNumeric>{rate.additionalRatePct > 0 ? `+${rate.additionalRatePct}%` : '—'}</TableCell>
                <TableCell><StatusBadge status={rate.status} /></TableCell>
                <TableActionsCell>
                  <RowActionMenu
                    groups={[[
                      rate.status === 'active'
                        ? { label: t('page.archive'), icon: <Archive />, disabled: updateRate.isPending, onClick: () => void handleToggleRate(rate.id, rate.status) }
                        : { label: t('page.activate'), icon: <ArchiveRestore />, disabled: updateRate.isPending, onClick: () => void handleToggleRate(rate.id, rate.status) },
                    ]]}
                  />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}
