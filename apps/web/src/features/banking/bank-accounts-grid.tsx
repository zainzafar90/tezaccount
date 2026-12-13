import { BookOpen, CheckCircle2, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { IconButton } from '../../components/ui/icon-button';
import type { BankBalanceDto } from './banking.types';

export interface BankAccountsGridProps {
  accounts: BankBalanceDto[];
  currencyPrefix: string;
  onEdit: (acct: BankBalanceDto) => void;
  onViewLedger?: (acct: BankBalanceDto) => void;
  onReconcile?: (acct: BankBalanceDto) => void;
}

function balanceToneClass(balance: number): string {
  if (balance < 0) {
    return 'text-rose-600 dark:text-rose-400';
  }

  if (balance === 0) {
    return 'text-ui-fg-subtle';
  }

  return 'text-emerald-600 dark:text-emerald-400';
}

export function BankAccountsGrid({
  accounts,
  currencyPrefix,
  onEdit,
  onViewLedger,
  onReconcile,
}: BankAccountsGridProps) {
  const { t } = useTranslation('banking');

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {accounts.map((acct) => {
        const defaultLabel = acct.code === '230901' ? t('accounts.cashRegister') : t('accounts.bankAccount');
        const subtitle = acct.bankName ? (
          <>
            {acct.bankName}
            {acct.bankAccountNo && (
              <>
                {' · '}
                <span dir="ltr">{acct.bankAccountNo}</span>
              </>
            )}
          </>
        ) : (
          defaultLabel
        );

        return (
          <div
            key={acct.id}
            className="flex flex-col justify-between rounded-lg bg-ui-bg-base p-4 shadow-elevation-card-rest"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-medium text-ui-fg-base">{acct.name}</p>
                    {acct.currencyCode && acct.currencyCode !== 'PKR' && <Badge color="sky">{acct.currencyCode}</Badge>}
                  </div>
                  <p className="mt-0.5 truncate text-sm text-ui-fg-subtle">{subtitle}</p>
                </div>
                <IconButton
                  variant="transparent"
                  size="xs"
                  aria-label={t('accounts.editAria', { name: acct.name })}
                  title={t('accounts.editAria', { name: acct.name })}
                  onClick={() => onEdit(acct)}
                >
                  <Pencil />
                </IconButton>
              </div>
              {acct.currencyCode && acct.currencyCode !== 'PKR' ? (
                <div className="mt-3 space-y-0.5">
                  <p className={`font-mono-num text-xl font-semibold ${balanceToneClass(acct.balanceTxn ?? 0)}`}>
                    {formatDisplayCurrency(acct.balanceTxn ?? 0, acct.currencyCode)}
                  </p>
                  <p className="font-mono-num text-sm text-ui-fg-subtle">
                    ≈ {formatDisplayCurrency(acct.balance, currencyPrefix)}
                  </p>
                </div>
              ) : (
                <p className={`mt-3 font-mono-num text-xl font-semibold ${balanceToneClass(acct.balance)}`}>
                  {formatDisplayCurrency(acct.balance, currencyPrefix)}
                </p>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ui-border-base pt-3">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-num text-xs text-ui-fg-muted">{acct.code}</span>
                <Badge color={acct.allowOverdraft ? 'amber' : 'zinc'}>
                  {acct.allowOverdraft ? t('accounts.overdraftAllowed') : t('accounts.noOverdraft')}
                </Badge>
              </div>
              <div className="flex items-center gap-1">
                {onViewLedger && (
                  <Button size="xs" variant="outline" onClick={() => onViewLedger(acct)}>
                    <BookOpen className="size-3" />
                    <span>{t('accounts.statement')}</span>
                  </Button>
                )}
                {onReconcile && (
                  <Button size="xs" variant="outline" onClick={() => onReconcile(acct)}>
                    <CheckCircle2 className="size-3" />
                    <span>{t('accounts.reconcile')}</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
