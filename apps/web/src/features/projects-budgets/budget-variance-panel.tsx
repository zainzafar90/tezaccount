import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { StatusDot } from '../../components/ui/badge';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { ProjectsBudgetsOverviewDto } from './projects-budgets.queries';

const MONEY = 'w-40 min-w-40';

type BudgetRow = ProjectsBudgetsOverviewDto['budgets'][number];

function BudgetVarianceTable({ budget }: { budget: BudgetRow }) {
  const { t } = useTranslation(['projects', 'common']);

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="min-w-64">{t('common:fields.account')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('budget')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('variance.actual')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('variance.variance')}</TableHeaderCell>
            <TableHeaderCell className="w-36 min-w-36">{t('common:fields.status')}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {budget.rows.map((row) => (
            <TableRow key={row.accountCode}>
              <TableCell className="min-w-64">
                <div className="w-0 min-w-full truncate" title={`${row.accountCode} · ${row.accountName}`}>
                  <span className="font-mono-num text-ui-fg-muted">{row.accountCode}</span>
                  <span className="ms-2 text-ui-fg-base">{row.accountName}</span>
                </div>
              </TableCell>
              <TableCell isNumeric>{formatCurrency(row.budget)}</TableCell>
              <TableCell isNumeric>{formatCurrency(row.actual)}</TableCell>
              <TableCell isNumeric className="font-medium text-ui-fg-base">{formatCurrency(row.variance)}</TableCell>
              <TableCell>
                <StatusDot color={row.favorable ? 'emerald' : 'rose'}>
                  {row.favorable ? t('variance.favorable') : t('variance.overShort')}
                </StatusDot>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function BudgetVariancePanel({ budgets }: { budgets: BudgetRow[] }) {
  const { t } = useTranslation('projects');

  return (
    <Container>
      <ContainerHeader title={t('variance.title')} />
      {budgets.length === 0 && (
        <ContainerSection className="py-10 text-center text-sm text-ui-fg-muted">{t('variance.empty')}</ContainerSection>
      )}
      {budgets.map((budget) => (
        <Fragment key={budget.id}>
          <ContainerSection className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
            <h3 className="text-sm font-medium text-ui-fg-base">{budget.name} ({budget.fiscalYear})</h3>
            <span className="font-mono-num text-sm text-ui-fg-muted">
              <DateText value={budget.startDate} /> → <DateText value={budget.endDate} />
            </span>
          </ContainerSection>
          <BudgetVarianceTable budget={budget} />
        </Fragment>
      ))}
    </Container>
  );
}
