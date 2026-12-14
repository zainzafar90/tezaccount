import type { CreateAccountInput, CreateManualJournalInput, DocumentDraftRef, ReverseJournalInput, UpdateAccountInput } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders } from '../../app/idempotent-mutation';
import type {
  AccountingBasis,
  AccountingStatementsResponse,
  ActiveBankAccountsResponse,
  ChartOfAccountsResponse,
  CoaAccountDto,
  JournalDetailDto,
  JournalRegisterDto,
  JournalRegisterParams,
} from './accounting.types';

function query(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      qs.set(key, String(value));
    }
  }

  return qs.toString();
}

function postJson<T>(url: string, body: unknown, idempotencyKey?: string): Promise<T> {
  return requestJson<T>(url, { method: 'POST', headers: idempotencyHeaders(idempotencyKey), body: JSON.stringify(body) });
}

export function fetchAccountingStatements(
  basis: AccountingBasis,
  businessUnitId?: string,
  fromDate?: string,
  toDate?: string,
  nominalPage?: { limit: number; offset: number },
  signal?: AbortSignal
): Promise<AccountingStatementsResponse> {
  const qs = query({ basis, limit: nominalPage?.limit, offset: nominalPage?.offset, businessUnitId, fromDate, toDate });

  return requestJson<AccountingStatementsResponse>(`/api/accounting/statements?${qs}`, { signal });
}

export function fetchJournalRegister(params: JournalRegisterParams, signal?: AbortSignal): Promise<JournalRegisterDto> {
  return requestJson<JournalRegisterDto>(`/api/accounting/journals?${query({ ...params })}`, { signal });
}

export function fetchJournalDetail(journalId: string, signal?: AbortSignal): Promise<JournalDetailDto> {
  return requestJson<JournalDetailDto>(`/api/accounting/journals/${encodeURIComponent(journalId)}`, { signal });
}

export function postManualJournalVoucher(payload: CreateManualJournalInput & { draft?: DocumentDraftRef }, idempotencyKey?: string) {
  return postJson<{ ok: boolean; journal: { voucherNo: string } }>('/api/accounting/journals', payload, idempotencyKey);
}

export function postJournalReversal(journalId: string, payload: ReverseJournalInput, idempotencyKey?: string) {
  return postJson<{ ok: boolean; reversal: { reversalVoucherNo: string } }>(
    `/api/accounting/journals/${journalId}/reverse`,
    payload,
    idempotencyKey
  );
}

export function fetchChartOfAccounts(): Promise<ChartOfAccountsResponse> {
  return requestJson<ChartOfAccountsResponse>('/api/accounting/accounts');
}

export function fetchActiveBankAccounts(): Promise<ActiveBankAccountsResponse> {
  return requestJson<ActiveBankAccountsResponse>('/api/banking/accounts');
}

export function postCreateAccount(payload: CreateAccountInput & { idempotencyKey?: string }, fallbackKey?: string) {
  const { idempotencyKey, ...body } = payload;

  return postJson<{ ok: boolean; account: { id: string; code: string; name: string } }>(
    '/api/accounting/accounts',
    body,
    idempotencyKey ?? fallbackKey
  );
}

export function patchUpdateAccount(accountId: string, payload: UpdateAccountInput) {
  return requestJson<{ ok: boolean; account: CoaAccountDto }>(`/api/accounting/accounts/${accountId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}
