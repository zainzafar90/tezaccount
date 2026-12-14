import type {
  CreateBankReconciliationInput,
  CreatePdcInput,
  DocumentDraftRef,
  PostBankTransferInput,
  PostCashVoucherInput,
  PostContraPaymentInput,
  TransitionPdcInput,
} from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders } from '../../app/idempotent-mutation';
import type {
  BankActivityRowDto,
  BankLedgerDto,
  BankReconciliationWorkspaceDto,
  BankingOverviewDto,
  ExpenseFormDto,
} from './banking.types';

function postJson<T>(path: string, payload: unknown, idempotencyKey?: string): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    headers: idempotencyHeaders(idempotencyKey),
    body: JSON.stringify(payload),
  });
}

export function fetchBankingOverview(signal?: AbortSignal) {
  return requestJson<BankingOverviewDto>('/api/banking/overview', { signal });
}

export function fetchExpenseForm(signal?: AbortSignal) {
  return requestJson<ExpenseFormDto>('/api/banking/expense-form', { signal });
}

export function postCreatePdc(payload: CreatePdcInput, idempotencyKey?: string) {
  return postJson<{ pdc: { chequeNumber: string } }>('/api/banking/pdcs', payload, idempotencyKey);
}

export function postTransitionPdc(pdcId: string, payload: TransitionPdcInput, idempotencyKey?: string) {
  return postJson<{ pdc: { status: string; settlementVoucherNo: string | null } }>(
    `/api/banking/pdcs/${pdcId}/transition`,
    payload,
    idempotencyKey
  );
}

export function postBankTransfer(payload: PostBankTransferInput & { draft?: DocumentDraftRef }, idempotencyKey?: string) {
  return postJson<{ transfer: { voucherNo: string } }>('/api/banking/transfers', payload, idempotencyKey);
}

export function postCashVoucher(payload: PostCashVoucherInput & { draft?: DocumentDraftRef }, idempotencyKey?: string) {
  return postJson<{ voucher: { voucherNo: string } }>('/api/banking/vouchers', payload, idempotencyKey);
}

export function postContraPayment(payload: PostContraPaymentInput, idempotencyKey?: string) {
  return postJson<{ contra: { voucherNo: string } }>('/api/banking/contra', payload, idempotencyKey);
}

export function postBankReconciliation(payload: CreateBankReconciliationInput, idempotencyKey?: string) {
  return postJson<{ reconciliation: { matchedCount: number } }>('/api/banking/reconciliations', payload, idempotencyKey);
}

export function fetchBankActivity(signal?: AbortSignal) {
  return requestJson<{ rows: BankActivityRowDto[] }>('/api/banking/activity', { signal });
}

export function fetchBankAccountLedger(
  bankAccountId: string,
  fromDate?: string,
  toDate?: string,
  page?: { limit: number; offset: number },
  signal?: AbortSignal
) {
  const qs = new URLSearchParams();

  if (page) {
    qs.set('limit', String(page.limit));
    qs.set('offset', String(page.offset));
  }

  if (fromDate) {
    qs.set('fromDate', fromDate);
  }

  if (toDate) {
    qs.set('toDate', toDate);
  }

  const serialized = qs.toString();
  const suffix = serialized ? `?${serialized}` : '';

  return requestJson<BankLedgerDto>(`/api/banking/accounts/${bankAccountId}/ledger${suffix}`, { signal });
}

export function fetchBankReconciliation(bankAccountId: string, asOfDate?: string, signal?: AbortSignal) {
  const suffix = asOfDate ? `?asOfDate=${encodeURIComponent(asOfDate)}` : '';

  return requestJson<BankReconciliationWorkspaceDto>(`/api/banking/accounts/${bankAccountId}/reconciliation${suffix}`, { signal });
}
