import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { StockAdjustmentsTable } from './stock-adjustments-table';
import type { WarehousesOverviewDto } from './warehouses.api';

export interface InventoryExtrasPanelsProps {
  header: ReactNode;
  productUoms: WarehousesOverviewDto['productUoms'];
  currencyPrefix: string;
}

export function InventoryExtrasPanels({ header, productUoms, currencyPrefix }: InventoryExtrasPanelsProps) {
  const { t } = useTranslation(['inventory', 'common']);

  return (
    <>
      <StockAdjustmentsTable header={header} currencyPrefix={currencyPrefix} />

      <Container>
        <ContainerHeader title={t('adjustments.packSizes', { count: productUoms.length })} />
        <TableContainer flush>
          <Table>
            <TableHead>
              <tr>
                <TableHeaderCell className="min-w-56">{t('adjustments.packColumns.product')}</TableHeaderCell>
                <TableHeaderCell className="w-32">{t('adjustments.packColumns.packUnit')}</TableHeaderCell>
                <TableHeaderCell align="end" className="w-32">{t('adjustments.packColumns.unitsPerPack')}</TableHeaderCell>
                <TableHeaderCell align="end" className="w-36">{t('adjustments.packColumns.packPrice')}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {productUoms.length === 0 && <TableEmptyRow colSpan={4}>{t('adjustments.packEmpty')}</TableEmptyRow>}
              {productUoms.map((pu) => (
                <TableRow key={pu.id}>
                  <TableCell className="max-w-80">
                    <span title={pu.productName} className="block truncate font-medium text-ui-fg-base">{pu.productName}</span>
                  </TableCell>
                  <TableCell><Badge color="zinc">{pu.uomCode}</Badge></TableCell>
                  <TableCell isNumeric>{pu.conversionFactor}</TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">
                    {pu.salePrice !== null ? formatDisplayCurrency(pu.salePrice, currencyPrefix) : t('adjustments.packAuto')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Container>
    </>
  );
}
