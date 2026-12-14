import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { Container, ContainerHeader } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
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
import type { ProjectsBudgetsOverviewDto } from './projects-budgets.queries';

const PAGE_SIZE = 25;
const MONEY = 'w-40 min-w-40';

type ProjectRow = ProjectsBudgetsOverviewDto['projects'][number];

export function ProjectProfitabilityPanel({ projects }: { projects: ProjectRow[] }) {
  const { t } = useTranslation('projects');
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(projects.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = projects.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <Container>
      <ContainerHeader title={t('profitability.title')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('profitability.project')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('budget')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('profitability.revenue')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('profitability.expenses')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('profitability.netPnl')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28 min-w-28">{t('profitability.usedPct')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {projects.length === 0 && <TableEmptyRow colSpan={6}>{t('profitability.empty')}</TableEmptyRow>}
            {pageRows.map((project) => (
              <TableRow key={project.id}>
                <TableCell className="min-w-56">
                  <div className="w-0 min-w-full">
                    <div className="truncate font-medium text-ui-fg-base" title={project.name}>{project.name}</div>
                    <div className="truncate font-mono-num text-xs text-ui-fg-muted">{project.code}</div>
                  </div>
                </TableCell>
                <TableCell isNumeric>{formatCurrency(project.budget)}</TableCell>
                <TableCell isNumeric>{formatCurrency(project.revenue)}</TableCell>
                <TableCell isNumeric>{formatCurrency(project.costOfSales + project.operatingExpenses)}</TableCell>
                <TableCell isNumeric className="font-medium text-ui-fg-base">{formatCurrency(project.netProfit)}</TableCell>
                <TableCell isNumeric>{project.budgetUsedPct.toFixed(1)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={projects.length} onPageChange={setPage} />
    </Container>
  );
}
