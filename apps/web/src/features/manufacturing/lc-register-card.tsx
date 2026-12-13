import { HandCoins } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Container, ContainerHeader } from '../../components/ui/container';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { ManufacturingOverviewDto } from './manufacturing.api';

export type LcRow = ManufacturingOverviewDto['lettersOfCredit'][number];

export interface LcRegisterCardProps {
  rows: LcRow[];
  cost: (amount: number, currency?: string) => string;
  onSettle: (lc: LcRow) => void;
}

export function LcRegisterCard({ rows, cost, onSettle }: LcRegisterCardProps) {
  const { t } = useTranslation(['manufacturing', 'common']);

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
                      label: t('page.lc.settle'), icon: <HandCoins />, onClick: () => onSettle(lc),
                    },
                  ]]} />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}
