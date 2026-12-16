import type { CreatePdcInput } from '@tezaccount/shared';
import type { RecordTranchePayload } from './khata.api';
import {
  isMoneyInput, resolveReceiptRoute, type ReceiptMethod, type ReceiptRoute, type ReceivePlan, type SplitMode,
} from './receive-payment-plan';

export interface ReceiveFormValues {
  customerId: string;
  paymentDate: string;
  amount: string;
  wht: string;
  method: ReceiptMethod;
  bankCode: string;
  chequeNo: string;
  chequeBank: string;
  chequeDate: string;
  notes: string;
  splitMode: SplitMode;
  businessUnitId?: string;
}

export type ReceiveRequest =
  | { route: 'tranche'; body: RecordTranchePayload }
  | { route: 'pdc'; body: CreatePdcInput };

const PAYMENT_MODE: Record<ReceiptMethod, string> = { cash: 'cash', bank: 'bank_transfer', cheque: 'cheque' };

function chequeReference(values: ReceiveFormValues): string | undefined {
  if (values.method !== 'cheque') {
    return undefined;
  }

  return `Cheque ${values.chequeNo.trim()} ${values.chequeBank.trim()}`.trim().slice(0, 120);
}

function buildTrancheBody(values: ReceiveFormValues, plan: ReceivePlan, today: string): RecordTranchePayload {
  const wht = values.wht.trim();
  const hasWht = wht !== '' && Number(wht) > 0;
  const hasBill = plan.allocations.length > 0;
  const isManual = values.splitMode === 'manual' && Boolean(plan.manualInvoiceId);
  const businessUnitId = !isManual && values.businessUnitId ? values.businessUnitId : undefined;
  const invoiceAllocations = !isManual && hasBill ? plan.allocations : undefined;

  return {
    customerId: values.customerId,
    invoiceId: isManual ? plan.manualInvoiceId : undefined,
    paymentDate: values.paymentDate || today,
    amountMajor: values.amount.trim(),
    whtMajor: hasWht ? wht : undefined,
    paymentMode: PAYMENT_MODE[values.method],
    bankAccountCode: values.method === 'cash' ? undefined : values.bankCode,
    allocationMode: values.splitMode,
    businessUnitId,
    invoiceAllocations,
    manualSplits: isManual ? plan.manualSplits : undefined,
    holdAsAdvance: isManual || hasBill ? undefined : true,
    reference: chequeReference(values),
    notes: values.notes.trim() || undefined,
  };
}

export function buildReceiveRequest(values: ReceiveFormValues, plan: ReceivePlan, today: string): ReceiveRequest {
  if (resolveReceiptRoute(values.method, values.chequeDate, today) === 'pdc') {
    return {
      route: 'pdc',
      body: {
        direction: 'PDCR',
        partyId: values.customerId,
        bankAccountCode: values.bankCode,
        issuingBankName: values.chequeBank.trim(),
        chequeNumber: values.chequeNo.trim(),
        chequeDate: values.chequeDate,
        depositDate: values.chequeDate,
        amountMajor: values.amount.trim(),
      },
    };
  }

  return { route: 'tranche', body: buildTrancheBody(values, plan, today) };
}

export interface ReceiveReadiness {
  values: ReceiveFormValues;
  plan: ReceivePlan;
  route: ReceiptRoute;
  keepAdvance: boolean;
  hasPicks?: boolean;
  splitKnown?: boolean;
}

function isChequeComplete(values: ReceiveFormValues): boolean {
  return values.chequeNo.trim().length >= 2 && values.chequeBank.trim().length >= 2 && values.bankCode !== '';
}

function isWhtValid(wht: string): boolean {
  return wht.trim() === '' || isMoneyInput(wht);
}

function hasWht(wht: string): boolean {
  return wht.trim() !== '' && Number(wht) > 0;
}

export function isReceiveReady({ values, plan, route, keepAdvance, hasPicks = false, splitKnown = true }: ReceiveReadiness): boolean {
  const base = values.customerId !== '' && isMoneyInput(values.amount) && Number(values.amount) > 0;

  if (!base || !splitKnown || !isWhtValid(values.wht)) {
    return false;
  }

  if (values.method !== 'cash' && values.bankCode === '') {
    return false;
  }

  if (values.method === 'cheque' && !isChequeComplete(values)) {
    return false;
  }

  if (route === 'pdc') {
    return !hasPicks && !hasWht(values.wht);
  }

  if (values.splitMode === 'manual' && (plan.manualError !== undefined || !plan.manualInvoiceId)) {
    return false;
  }

  if (values.splitMode !== 'manual' && values.businessUnitId && plan.appliedMinor <= 0n) {
    return false;
  }

  return !plan.picksExceedAmount && (plan.surplusMinor === 0n || keepAdvance);
}

export type ReceiveKeyAction = 'post' | 'advance' | 'ignore';

export interface ReceiveKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  defaultPrevented: boolean;
  targetTag: string;
}

export function classifyReceiveKey(event: ReceiveKeyEvent): ReceiveKeyAction {
  if (event.key !== 'Enter' || event.defaultPrevented) {
    return 'ignore';
  }

  if (event.ctrlKey || event.metaKey) {
    return 'post';
  }

  return event.targetTag === 'INPUT' ? 'advance' : 'ignore';
}

const FOCUSABLE = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

export function focusNextField(form: HTMLElement, current: Element): void {
  const fields = [...form.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const index = fields.indexOf(current as HTMLElement);

  fields[index + 1]?.focus();
}
