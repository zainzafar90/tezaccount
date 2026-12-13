import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { IrisAnnexH1Row, IrisAnnexJRow } from './tax.api';

const QTY = 'w-28 min-w-28';
const MONEY = 'w-40 min-w-40';

interface AnnexTableProps<Row> {
  rows: Row[];
  emptyMessage: ReactNode;
}

export function AnnexH1Table({ rows, emptyMessage }: AnnexTableProps<IrisAnnexH1Row>) {
  const { t } = useTranslation(['tax', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="w-32 min-w-32">{t('annex.hsCode')}</TableHeaderCell>
            <TableHeaderCell className="min-w-56">{t('common:fields.product')}</TableHeaderCell>
            <TableHeaderCell align="end" className={QTY}>{t('annex.purchased')}</TableHeaderCell>
            <TableHeaderCell align="end" className={QTY}>{t('annex.sold')}</TableHeaderCell>
            <TableHeaderCell align="end" className={QTY}>{t('annex.closing')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('annex.taxableSales')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('annex.outputGst')}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={7}>{emptyMessage}</TableEmptyRow>}
          {rows.map((row) => (
            <TableRow key={row.productCode}>
              <TableCell className="font-mono-num">
                {row.hsCode === 'MISSING' ? <Badge color="amber">{t('annex.missingHs')}</Badge> : row.hsCode}
              </TableCell>
              <TableCell className="min-w-56">
                <div className="w-0 min-w-full truncate font-medium text-ui-fg-base" title={row.productName}>{row.productName}</div>
              </TableCell>
              <TableCell isNumeric>{row.purchasedQty}</TableCell>
              <TableCell isNumeric>{row.soldQty}</TableCell>
              <TableCell isNumeric>{row.closingQty}</TableCell>
              <TableCell isNumeric>{formatDisplayCurrency(row.soldTaxableValue, currencyPrefix)}</TableCell>
              <TableCell isNumeric>{formatDisplayCurrency(row.outputSalesTax, currencyPrefix)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function AnnexJTable({ rows, emptyMessage }: AnnexTableProps<IrisAnnexJRow>) {
  const { t } = useTranslation(['tax', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="min-w-56">{t('common:fields.supplier')}</TableHeaderCell>
            <TableHeaderCell className="w-36 min-w-36">{t('annex.ntn')}</TableHeaderCell>
            <TableHeaderCell className="w-32 min-w-32">{t('common:fields.status')}</TableHeaderCell>
            <TableHeaderCell align="end" className={QTY}>{t('annex.bills')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('annex.taxablePurchases')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('annex.inputGst')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('annex.whtWithheld')}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={7}>{emptyMessage}</TableEmptyRow>}
          {rows.map((row) => (
            <TableRow key={row.supplierCode}>
              <TableCell className="min-w-56">
                <div className="w-0 min-w-full truncate font-medium text-ui-fg-base" title={row.supplierName}>{row.supplierName}</div>
              </TableCell>
              <TableCell className="font-mono-num">{row.ntn}</TableCell>
              <TableCell>
                <Badge color={row.filerStatus === 'Filer' ? 'emerald' : 'amber'}>
                  {row.filerStatus === 'Filer' ? t('annex.filer') : t('annex.nonFiler')}
                </Badge>
              </TableCell>
              <TableCell isNumeric>{row.billCount}</TableCell>
              <TableCell isNumeric>{formatDisplayCurrency(row.taxablePurchases, currencyPrefix)}</TableCell>
              <TableCell isNumeric>{formatDisplayCurrency(row.inputSalesTax, currencyPrefix)}</TableCell>
              <TableCell isNumeric>{formatDisplayCurrency(row.whtWithheld, currencyPrefix)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
