import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { RecurringOverviewDto } from './workforce-recurring.api';

type WorkforceKey = ParseKeys<'workforce'>;

const PAGE_SIZE = 25;

export const TPL_TYPE_KEYS: Record<string, WorkforceKey> = {
  EP: 'templateTypesShort.EP',
  ER: 'templateTypesShort.ER',
  SI: 'templateTypesShort.SI',
  JN: 'templateTypesShort.JN',
};
export const PATTERN_KEYS: Record<string, WorkforceKey> = {
  daily: 'patterns.daily',
  weekly: 'patterns.weekly',
  monthly: 'patterns.monthly',
  ordinal: 'patterns.ordinal',
  yearly: 'patterns.yearly',
};

export interface RecurringTemplatesTableProps {
  templates: RecurringOverviewDto['templates'];
  today: string;
  runPending: boolean;
  togglePending: boolean;
  onRun?: (id: string) => void;
  onToggle?: (id: string, status: string) => void;
}

export function RecurringTemplatesTable({ templates, today, runPending, togglePending, onRun, onToggle }: RecurringTemplatesTableProps) {
  const { t } = useTranslation(['workforce', 'common']);
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(templates.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = templates.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  function templateTypeLabel(type: string): string {
    const key = TPL_TYPE_KEYS[type];

    return key ? t(key) : type;
  }

  function patternLabel(pattern: string): string {
    const key = PATTERN_KEYS[pattern];

    return key ? t(key) : pattern;
  }

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('recurringTable.schedule')}</TableHeaderCell>
              <TableHeaderCell className="w-36">{t('recurringTable.nextRun')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={4}>{t('recurringTable.empty')}</TableEmptyRow>}
            {pageRows.map((tpl) => {
              const due = Boolean(onRun && tpl.status === 'active' && tpl.nextRunDate && tpl.nextRunDate <= today);
              const toggleable = Boolean(onToggle && (tpl.status === 'active' || tpl.status === 'paused'));
              const active = tpl.status === 'active';

              return (
                <TableRow key={tpl.id}>
                  <TableCell className="max-w-80">
                    <p className="truncate font-medium text-ui-fg-base" title={tpl.name}>{tpl.name}</p>
                    <p className="truncate text-xs text-ui-fg-muted">{templateTypeLabel(tpl.templateType)} · {patternLabel(tpl.pattern)}</p>
                  </TableCell>
                  <TableCell className="font-mono-num">{tpl.nextRunDate ?? '—'}</TableCell>
                  <TableCell><StatusBadge status={tpl.status} /></TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[
                        [due && { label: t('recurringTable.run'), icon: <Play />, disabled: runPending, onClick: () => onRun?.(tpl.id) }],
                        [toggleable && {
                          label: active ? t('recurringTable.pause') : t('recurringTable.resume'),
                          icon: active ? <Pause /> : <Play />,
                          disabled: togglePending,
                          onClick: () => onToggle?.(tpl.id, tpl.status),
                        }],
                      ]}
                    />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={templates.length} onPageChange={setPage} />
    </>
  );
}
