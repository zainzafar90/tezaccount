import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { ManufacturingOverviewDto } from './manufacturing.api';

export interface LandedCostsTableProps {
  rows: ManufacturingOverviewDto['landedCosts'];
  cost: (amount: number) => string;
}

const BASIS_LABELS: Record<string, ParseKeys<'manufacturing'>> = {
  by_value: 'landed.byValue',
  by_qty: 'landed.byQty',
  exact: 'landed.exact',
};

export function LandedCostsTable({ rows, cost }: LandedCostsTableProps) {
  const { t } = useTranslation(['manufacturing', 'common']);

  if (rows.length === 0) {
    return null;
  }

  return (
    <Container>
      <ContainerHeader title={t('landed.register.heading')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-44">{t('landed.register.voucher')}</TableHeaderCell>
              <TableHeaderCell className="min-w-40">{t('landed.register.reference')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
              <TableHeaderCell className="min-w-44">{t('landed.basis')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('landed.register.capitalized')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('landed.register.cogsCatchup')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('landed.register.total')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {rows.map((row) => {
              const basis = BASIS_LABELS[row.allocationMethod];

              return (
                <TableRow key={row.id}>
                  <TableCell className="font-mono-num">
                    <p className="font-medium text-ui-fg-base">{row.voucherNo}</p>
                    {row.lcNumber && <p>{t('landed.lcNumber')} · {row.lcNumber}</p>}
                    {row.shipmentRef && <p>{row.shipmentRef}</p>}
                  </TableCell>
                  <TableCell className="max-w-64">
                    <span title={row.reference} className="block truncate">{row.reference}</span>
                  </TableCell>
                  <TableCell className="font-mono-num"><DateText value={row.date} /></TableCell>
                  <TableCell>
                    <Badge color="zinc">{basis ? t(basis) : row.allocationMethod}</Badge>
                    <p className="mt-1">{t('landed.layers', { count: row.layerCount })}</p>
                  </TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">{cost(row.capitalized)}</TableCell>
                  <TableCell isNumeric>{cost(row.cogsCatchup)}</TableCell>
                  <TableCell isNumeric className="font-medium text-ui-fg-base">{cost(row.totalCharges)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}
