import { useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { AccountFormDrawer, type EditableAccountSeed } from '../accounting/account-form-drawer';
import { BankAccountLedgerDrawer } from '../banking/bank-account-ledger-drawer';
import { BankAccountsGrid } from '../banking/bank-accounts-grid';
import { useBankingOverview } from '../banking/banking.queries';
import type { BankBalanceDto } from '../banking/banking.types';

export interface SettingsBankAccountsPanelProps {
  onNavigate: NavigateFn;
}

export function SettingsBankAccountsPanel({ onNavigate }: SettingsBankAccountsPanelProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('settings');
  const bankingQuery = useBankingOverview();
  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<EditableAccountSeed | null>(null);
  const [ledgerBankId, setLedgerBankId] = useState<string | null>(null);

  if (bankingQuery.isPending && !bankingQuery.data) {
    return (
      <Container>
        <ContainerSection className="py-10 text-center text-sm text-ui-fg-muted">{t('bank.loading')}</ContainerSection>
      </Container>
    );
  }

  if (bankingQuery.isError || !bankingQuery.data) {
    return (
      <Container>
        <ContainerSection role="alert" className="text-sm text-ui-fg-error">{t('bank.loadFailed')}</ContainerSection>
      </Container>
    );
  }

  const data = bankingQuery.data;
  const totalBalance = data.bankAccounts.reduce((sum, acct) => sum + acct.balance, 0);
  const bankSections = data.bankSectionId
    ? [{ id: data.bankSectionId, code: '2309', name: t('bank.sectionName'), category: 'asset' }]
    : [];

  function openAddBank() {
    setEditingAccount(null);
    setFormOpen(true);
  }

  function openEditBank(acct: BankBalanceDto) {
    setEditingAccount({
      id: acct.id,
      code: acct.code,
      name: acct.name,
      sectionId: data.bankSectionId ?? '',
      isBankOrCash: true,
      allowPaymentReceipt: true,
      allowOverdraft: acct.allowOverdraft,
      bankName: acct.bankName,
      bankAccountNo: acct.bankAccountNo,
      iban: acct.iban,
      isSystemAccount: acct.isSystemAccount,
      status: 'active',
    });
    setFormOpen(true);
  }

  return (
    <div className="flex flex-col gap-y-2">
      <Container>
        <ContainerHeader
          title={t('bank.title', { count: data.bankAccounts.length })}
          subtitle={t('bank.usedAcross')}
          actions={
            <>
              <Button size="sm" onClick={() => onNavigate('banking')}>
                <span>{t('bank.openBanking')}</span>
                <ArrowRight className="size-3.5 rtl:rotate-180" />
              </Button>
              <Button size="sm" onClick={openAddBank}>
                <Plus className="size-4" />
                <span>{t('bank.add')}</span>
              </Button>
            </>
          }
        />
        <ContainerSection className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2 sm:items-center">
          <span className="text-ui-fg-subtle">{t('bank.combined')}</span>
          <span className="font-mono-num font-medium text-ui-fg-base sm:text-end">{formatDisplayCurrency(totalBalance, currencyPrefix)}</span>
        </ContainerSection>
      </Container>

      <BankAccountsGrid
        accounts={data.bankAccounts}
        currencyPrefix={currencyPrefix}
        onEdit={openEditBank}
        onViewLedger={(acct) => setLedgerBankId(acct.id)}
        onReconcile={(acct) => onNavigate('banking', { bankingTab: 'reconcile', bankAccountId: acct.id })}
      />

      <AccountFormDrawer
        key={editingAccount?.id ?? (formOpen ? 'new-bank-settings' : 'closed')}
        isOpen={formOpen}
        sections={bankSections}
        defaultSectionId={data.bankSectionId ?? undefined}
        suggestedCode={data.nextBankCode}
        isBankOnly
        today={data.today}
        editing={editingAccount}
        onClose={() => {
          setFormOpen(false);
          setEditingAccount(null);
        }}
      />

      <BankAccountLedgerDrawer
        bankAccountId={ledgerBankId}
        currencyPrefix={currencyPrefix}
        onClose={() => setLedgerBankId(null)}
      />
    </div>
  );
}
