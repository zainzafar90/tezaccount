import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { RecurringOverviewDto } from './workforce-recurring.api';

type WorkforceKey = ParseKeys<'workforce'>;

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

  function templateTypeLabel(type: string): string {
    const key = TPL_TYPE_KEYS[type];

    return key ? t(key) : type;
  }

  function patternLabel(pattern: string): string {
    const key = PATTERN_KEYS[pattern];

    return key ? t(key) : pattern;
  }

  return (
    <TableContainer>
      <table className="w-full min-w-[560px] table-fixed text-start">
        <colgroup>
          <col style={{ width: '48%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: 64 }} />
        </colgroup>
        <thead>
          <tr>
            <th className="px-3.5 py-2.5 text-start">{t('recurringTable.schedule')}</th>
            <th className="px-3.5 py-2.5 text-start">{t('recurringTable.nextRun')}</th>
            <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
            <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
          </tr>
        </thead>
        <tbody>
          {templates.length === 0 ? (
            <tr><td colSpan={4} className="px-4 py-8 text-center text-[var(--ui-fg-muted)]">{t('recurringTable.empty')}</td></tr>
          ) : (
            templates.map((tpl) => {
              const items: ActionMenuItem[] = [];

              if (onRun && tpl.status === 'active' && tpl.nextRunDate && tpl.nextRunDate <= today) {
                items.push({ label: t('recurringTable.run'), icon: <Play />, disabled: runPending, onClick: () => onRun(tpl.id) });
              }

              if (onToggle && (tpl.status === 'active' || tpl.status === 'paused')) {
                items.push({
                  label: tpl.status === 'active' ? t('recurringTable.pause') : t('recurringTable.resume'),
                  icon: tpl.status === 'active' ? <Pause /> : <Play />,
                  disabled: togglePending,
                  onClick: () => onToggle(tpl.id, tpl.status),
                });
              }

              return (
                <tr key={tpl.id}>
                  <td className="px-3.5 py-2">
                    <p className="truncate font-medium text-[var(--ui-fg-base)]" title={tpl.name}>{tpl.name}</p>
                    <p className="truncate text-xs text-[var(--ui-fg-muted)]">{templateTypeLabel(tpl.templateType)} · {patternLabel(tpl.pattern)}</p>
                  </td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">{tpl.nextRunDate ?? '—'}</td>
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={tpl.status} /></td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${tpl.name}`} items={items} />
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </TableContainer>
  );
}
