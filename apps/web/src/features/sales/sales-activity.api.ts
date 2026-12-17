import type { ParseKeys } from 'i18next';
import type { ListRanges, StatementLineItemDto } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { partyDirectoryQuery, type DirectoryContact, type DirectoryParams } from '../masters/party-directory.api';

export interface SalesListParams extends ListRanges {
  q?: string;
  limit?: number;
  offset?: number;
  customerId?: string;
  customerIds?: string[];
  dateFrom?: string;
  dateTo?: string;
  documentStatus?: string;
  documentStatuses?: string[];
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export function salesListQuery(params?: SalesListParams) {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === false || (key === 'offset' && !value)) {
      continue;
    }

    if (Array.isArray(value)) {
      const joined = value.filter(Boolean).join(',');

      if (joined) {
        query.set(key, joined);
      }

      continue;
    }

    if ((key === 'statusFilter' || key === 'paymentMode' || key === 'documentStatus') && value === 'all') {
      continue;
    }

    const text = value === true ? '1' : String(value).trim();

    if (text) {
      query.set(key, text);
    }
  }

  if (params?.sortBy) {
    query.set('sortDir', params.sortDir ?? 'desc');
  }

  const serialized = query.toString();

  return serialized ? '?' + serialized : '';
}

export interface SalesReceiptsQueryParams extends SalesListParams {
  paymentMode?: string;
  paymentModes?: string[];
  bankAccountId?: string;
  bankAccountIds?: string[];
}

export interface SalesReceiptsRegisterResponse {
  totalReceipts?: number;
  bankAccounts: Array<{ id: string; code: string; name: string }>;
  businessUnits?: Array<{ id: string; code: string; name: string; status?: string }>;
  totalCollected: number;
  totalWht: number;
  receipts: Array<{
    id: string;
    voucherNo: string;
    docType: string;
    status?: string;
    receiptDate: string;
    customerId: string;
    customerName: string;
    customerPhone?: string;
    customerAccountNo: string;
    bankName: string;
    paymentMode: string;
    allocationMode: string;
    cashAmount: number;
    whtAmount: number;
    totalSettled: number;
    unallocated: number;
    reference: string;
    notes: string;
    allocatedInvoices: string[];
    divisions?: string[];
  }>;
}

export interface SalesCustomersResponse {
  totalCustomers: number;
  totalOpenBalance: number;
  customers: Array<DirectoryContact & {
    id: string;
    accountNumber: string;
    name: string;
    phone: string;
    termDays: number;
    creditLimit: number;
    openBalance: number;
    defaultDiscountPct: number;
  }>;
}

export interface CustomerStatementResponse {
  fromDate?: string | null;
  toDate?: string | null;
  detailed?: boolean;
  customer: {
    id: string;
    accountNumber: string;
    name: string;
    phone: string;
    creditLimit: number;
    creditLimitMinor?: string;
    termDays: number;
  };
  broughtForward: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  closingBalanceMinor?: string;
  openByUnit: Array<{ unitId: string; unitName: string; remaining: number }>;
  rows: Array<{
    date: string;
    docType: string;
    details: string;
    reference: string;
    notes?: string;
    voucherNo: string;
    debit: number;
    credit: number;
    balance: number;
    items?: StatementLineItemDto[];
  }>;
}

export function fetchSalesReceipts(params?: SalesReceiptsQueryParams, signal?: AbortSignal): Promise<SalesReceiptsRegisterResponse> {
  return requestJson<SalesReceiptsRegisterResponse>('/api/sales/receipts' + salesListQuery(params), { signal });
}

export function fetchSalesCustomers(params?: DirectoryParams, signal?: AbortSignal): Promise<SalesCustomersResponse> {
  return requestJson<SalesCustomersResponse>('/api/sales/customers' + partyDirectoryQuery(params), { signal });
}

export function fetchCustomerStatement(
  customerId: string,
  fromDate?: string,
  toDate?: string,
  detailed = false,
  signal?: AbortSignal
): Promise<CustomerStatementResponse> {
  const qs = new URLSearchParams();

  if (fromDate) {
    qs.set('fromDate', fromDate);
  }

  if (toDate) {
    qs.set('toDate', toDate);
  }

  if (detailed) {
    qs.set('detailed', '1');
  }

  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  return requestJson<CustomerStatementResponse>(`/api/sales/customers/${encodeURIComponent(customerId)}/statement${suffix}`, { signal });
}

type SalesKey = ParseKeys<'sales'>;

const PAYMENT_MODE_KEYS: Record<string, SalesKey> = {
  cash: 'paymentModes.cash',
  bank_transfer: 'paymentModes.bank_transfer',
  cheque: 'paymentModes.cheque',
  pdc: 'paymentModes.pdc',
  card: 'paymentModes.card',
  online_wallet: 'paymentModes.online_wallet',
  contra: 'paymentModes.contra',
};

export function paymentModeKey(mode: string): SalesKey | null {
  return PAYMENT_MODE_KEYS[mode] ?? null;
}
