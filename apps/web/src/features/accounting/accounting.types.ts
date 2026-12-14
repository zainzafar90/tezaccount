import type { ParseKeys, TFunction } from 'i18next';

type AccountingKey = ParseKeys<['accounting', 'common']>;
export type AccountingBasis = 'accrual' | 'cash';

export interface NominalActivityRowItem {
  entryId: string;
  voucherNo: string;
  date: string;
  accountCode: string;
  accountName: string;
  businessUnitName: string;
  description: string;
  debit: number;
  credit: number;
}

export interface ClearingLogItem {
  id: string;
  date: string;
  reason: string;
  fromLabel: string;
  toUnitName: string;
  amount: number;
  reference: string;
}

export interface AccountingStatementsResponse {
  trialBalance: {
    isBalanced: boolean;
    totalClosingDebit: number;
    totalClosingCredit: number;
    rows: Array<{ accountCode: string; accountName: string; netDebit: number; netCredit: number }>;
  };
  profitAndLoss: {
    revenue: number;
    costOfSales: number;
    grossProfit: number;
    operatingExpenses: number;
    netProfit: number;
  };
  nominalActivityCount: number;
  nominalRows: NominalActivityRowItem[];
  coaCount: number;
  clearings: ClearingLogItem[];
}

interface JournalHeader {
  id: string;
  voucherType: string;
  voucherNo: string;
  entryDate: string;
  reference: string;
  memo: string;
  status: string;
  reversedByEntryId: string | null;
  reversalOfEntryId: string | null;
}

export interface JournalRegisterDto {
  today: string;
  totalEntries: number;
  filteredTotalDebit: number | null;
  accounts: Array<{ code: string; name: string; category: string }>;
  journals: Array<JournalHeader & { totalDebit: number }>;
}

export interface JournalDetailDto {
  canPrint: boolean;
  entry: JournalHeader;
  lines: Array<{
    id: string;
    accountCode: string;
    accountName: string;
    divisionName: string;
    description: string;
    debit: number;
    credit: number;
  }>;
}

export interface JournalRegisterParams {
  limit: number;
  offset: number;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface AccountSectionDto {
  id: string;
  code: string;
  name: string;
  category: string;
}

export interface CoaAccountDto {
  id: string;
  code: string;
  name: string;
  category: string;
  sectionId: string;
  sectionCode: string;
  sectionName: string;
  isBankOrCash: boolean;
  isControlAccount: boolean;
  allowPaymentReceipt: boolean;
  allowOverdraft: boolean;
  bankName: string | null;
  bankAccountNo: string | null;
  iban: string | null;
  isSystemAccount: boolean;
  status: string;
  balanceMinor: string;
  balance: number;
}

export type ActiveBankAccountDto = Pick<
  CoaAccountDto,
  'id' | 'code' | 'name' | 'sectionId' | 'allowPaymentReceipt' | 'allowOverdraft' | 'bankName' | 'bankAccountNo' | 'iban' | 'isSystemAccount' | 'balanceMinor' | 'balance'
>;

export interface ChartOfAccountsResponse {
  today: string;
  sections: AccountSectionDto[];
  accounts: CoaAccountDto[];
}

export interface ActiveBankAccountsResponse {
  today: string;
  bankSectionId: string | null;
  accounts: ActiveBankAccountDto[];
}

export type AccountingTFunction = TFunction<['accounting', 'common']>;

const CATEGORY_KEYS: Record<string, AccountingKey> = {
  asset: 'types.asset',
  liability: 'types.liability',
  equity: 'types.equity',
  income: 'types.income',
  expense: 'types.expense',
};

export function categoryLabel(t: AccountingTFunction, category: string): string {
  const key = CATEGORY_KEYS[category];

  return key ? t(key) : category;
}
