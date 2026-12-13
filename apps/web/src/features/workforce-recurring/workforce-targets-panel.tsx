import { Banknote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { ActionMenu } from '../../components/ui/action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';

export interface WorkforceTargetsPanelProps {
  targets: WorkforceOverviewDto['targets'];
  payouts: WorkforceOverviewDto['payouts'];
  onPayCommission: (id: string) => void;
}

export function WorkforceTargetsPanel({ targets, payouts, onPayCommission }: WorkforceTargetsPanelProps) {
  const { t } = useTranslation(['workforce', 'common']);

  return (
    <div className="space-y-4">
      <TableContainer>
        <table className="w-full min-w-[540px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '40%' }} />
            <col style={{ width: '20%' }} />
            <col style={{ width: '20%' }} />
            <col style={{ width: '20%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('targets.employee')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('targets.target')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('targets.actual')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('targets.progress')}</th>
            </tr>
          </thead>
          <tbody>
            {targets.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-[var(--ui-fg-muted)]">{t('targets.empty')}</td></tr>
            ) : (
              targets.map((tgt) => (
                <tr key={tgt.id}>
                  <td className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]">{tgt.employeeName}</td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-subtle)]">{formatCurrency(tgt.revenueTarget)}</td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-subtle)]">{formatCurrency(tgt.actualRevenue)}</td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">{tgt.attainmentPct}%</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      {payouts.length > 0 && (
        <TableContainer>
          <table className="w-full min-w-[580px] table-fixed text-start">
            <colgroup>
              <col style={{ width: '22%' }} />
              <col style={{ width: '32%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: 64 }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-3.5 py-2.5 text-start">{t('targets.voucher')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('targets.employee')}</th>
                <th className="px-3.5 py-2.5 text-end">{t('targets.commission')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
                <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
              </tr>
            </thead>
            <tbody>
              {payouts.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono-num truncate px-3.5 py-2 text-[var(--ui-fg-base)]">{p.voucherNo}</td>
                  <td className="truncate px-3.5 py-2 text-[var(--ui-fg-base)]">{p.employeeName}</td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">{formatCurrency(p.commission)}</td>
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={p.status === 'accrued' ? 'pending' : 'paid'} /></td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <ActionMenu
                      variant="icon"
                      ariaLabel={`${t('common:fields.actions')} ${p.voucherNo}`}
                      items={p.status === 'accrued' ? [{ label: t('targets.pay'), icon: <Banknote />, onClick: () => onPayCommission(p.id) }] : []}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableContainer>
      )}
    </div>
  );
}
