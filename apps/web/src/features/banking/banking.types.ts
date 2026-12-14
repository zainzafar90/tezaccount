export interface BankBalanceDto {
  id: string;
  code: string;
  name: string;
  currencyCode?: string;
  sectionId: string;
  bankName: string | null;
  bankAccountNo: string | null;
  iban: string | null;
  allowPaymentReceipt: boolean;
  allowOverdraft: boolean;
  isSystemAccount: boolean;
  balanceTxn?: number;
  balanceMinor: string;
  balance: number;
}

export interface PdcDto {
  printable: boolean;
  id: string;
  direction: 'PDCR' | 'PDCP';
  partyName: string;
  bankAccountCode: string;
  bankAccountName: string;
  issuingBankName: string;
  chequeNumber: string;
  chequeDate: string;
  depositDate: string;
  amountMinor: string;
  amount: number;
  status: string;
}

export interface BankingOverviewDto {
  today: string;
  bankSectionId: string | null;
  nextBankCode: string;
  summary: { pendingPdcCount: number };
  bankAccounts: BankBalanceDto[];
  pdcs: PdcDto[];
  expenseAccounts: Array<{ id: string; code: string; name: string; category: string }>;
  customers: Array<{ id: string; name: string }>;
  suppliers: Array<{ id: string; name: string }>;
}

export interface BankLineDto {
  id: string;
  entryDate: string;
  voucherType: string;
  typeLabel: string;
  voucherNo: string;
  description: string;
  moneyIn: number;
  moneyOut: number;
}

export interface BankActivityRowDto extends BankLineDto {
  bankAccountId: string;
  bankAccountName: string;
  currencyCode?: string;
  moneyInTxn?: number;
  moneyOutTxn?: number;
}

export interface BankLedgerDto {
  account: { name: string; currencyCode?: string; bankName: string | null; bankAccountNo: string | null };
  openingBalance: number;
  totalRows: number;
  closingBalance: number;
  endingBalance: number;
  totalMoneyIn: number;
  totalMoneyOut: number;
  rows: Array<BankLineDto & { runningBalance: number }>;
}

export interface BankReconciliationWorkspaceDto {
  account: { currencyCode?: string };
  priorReconciledMinor: string;
  bookMinor: string;
  minorDigits: number;
  unreconciledLines: Array<BankLineDto & { netMinor: string; moneyInMinor: string; moneyOutMinor: string }>;
  history: Array<{ id: string; statementDate: string; statementMinor: string; differenceMinor: string; matchedCount: number }>;
}

export interface ExpenseFormDto {
  today: string;
  paymentAccounts: Array<{ code: string; name: string }>;
  expenseAccounts: Array<{ code: string; name: string; category: string }>;
  defaults: { cashAccountCode: string | null };
}

export type BankingDrawerMode = 'pdc' | 'transfer' | 'expense' | 'receipt' | 'contra';

export interface BankingEntryForm {
  direction: 'PDCR' | 'PDCP';
  customerId: string;
  supplierId: string;
  fromCode: string;
  toCode: string;
  offsetCode: string;
  amount: string;
  exchangeRate: string;
  entryDate: string;
  chequeNumber: string;
  issuingBank: string;
  depositDate: string;
  memo: string;
}

export function buildInitialEntryForm(data: Pick<BankingOverviewDto, 'today'>): BankingEntryForm {
  return {
    direction: 'PDCR',
    customerId: '',
    supplierId: '',
    fromCode: '',
    toCode: '',
    offsetCode: '',
    amount: '',
    exchangeRate: '',
    entryDate: data.today,
    chequeNumber: '',
    issuingBank: 'Meezan Bank',
    depositDate: data.today,
    memo: '',
  };
}

export function isEntryFormComplete(mode: BankingDrawerMode, form: BankingEntryForm): boolean {
  const hasAmount = form.amount.trim() !== '';

  if (mode === 'contra') {
    return hasAmount && Boolean(form.customerId && form.supplierId);
  }

  if (mode === 'transfer') {
    return hasAmount && Boolean(form.fromCode && form.toCode) && form.fromCode !== form.toCode;
  }

  if (mode === 'pdc') {
    return hasAmount && Boolean(form.fromCode && (form.direction === 'PDCR' ? form.customerId : form.supplierId));
  }

  return hasAmount && Boolean(form.fromCode && form.offsetCode);
}
