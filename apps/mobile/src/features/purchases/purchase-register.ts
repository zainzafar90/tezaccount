import { createSupplierSchema } from '@tezaccount/shared';
import type { z } from 'zod';
import { ApiError } from '../../core/api-error';
import { documentStatusLabel, documentStatusTone, paymentModeLabel } from '../../design/document-labels';
import { friendlyDate } from '../../design/friendly-date';
import { formatMajorMoney, formatRupees, readMinor } from '../../design/money';
import type { RowTone } from '../../design/register';
import type { Badge } from '../../design/status-badge';
import { billsSchema, paymentsSchema, suppliersSchema } from './purchase-register.schemas';

export { billsSchema, paymentsSchema, suppliersSchema };

export interface PurchaseEntry {
  id: string;
  title: string;
  detail: string;
  amount?: string;
  caption?: string;
  badge?: Badge;
  tone?: RowTone;
}

export interface PurchasePage {
  rows: PurchaseEntry[];
  total: number;
  payable?: bigint;
}

function payableTone(balance: bigint): RowTone {
  if (balance === 0n) {
    return 'muted';
  }

  return balance > 0n ? 'danger' : 'money';
}

export function supplierPage(data: z.infer<typeof suppliersSchema>, canViewCost: boolean): PurchasePage {
  const show = canViewCost && data.showBalance;
  const rows = data.suppliers.map((item): PurchaseEntry => {
    const contact = item.phone || item.mobile;
    const detail = [item.accountNumber, contact, item.status === 'inactive' && 'Inactive'].filter(Boolean).join(' · ');
    const entry = { id: item.id, title: item.businessName, detail };

    if (!show) {
      return entry;
    }

    const balance = readMinor(item.balanceDue, item.balanceDueMinor);
    const amount = formatRupees(balance < 0n ? -balance : balance);
    const direction = balance > 0n ? 'You owe' : 'In credit';

    return { ...entry, amount, caption: balance === 0n ? 'Settled' : direction, tone: payableTone(balance) };
  });

  return {
    rows, total: data.totalSuppliers,
    payable: show ? readMinor(data.totalPayables, data.totalPayablesMinor) : undefined,
  };
}

export function billPage(data: z.infer<typeof billsSchema>): PurchasePage {
  if (data.hideCostAndMargin) {
    throw new ApiError('Supplier bills restricted', { kind: 'http', status: 403 });
  }

  const rows = data.bills.map((bill): PurchaseEntry => {
    const ccy = (bill.currencyCode || 'PKR').toUpperCase();
    const isForeign = ccy !== 'PKR' && bill.totalTxn !== undefined;
    const balance = readMinor(bill.balanceDue, bill.balanceDueMinor);
    const open = balance > 0n && bill.status !== 'voided' && bill.status !== 'draft' && bill.docType !== 'VC';
    const dueLabel = isForeign && bill.balanceDueTxn !== undefined
      ? formatMajorMoney(bill.balanceDueTxn, ccy)
      : formatRupees(balance);
    let badge: Badge = { label: documentStatusLabel(bill.status), tone: documentStatusTone(bill.status) };

    if (bill.docType === 'VC' && bill.status !== 'voided') {
      badge = { label: 'Credit note', tone: 'info' };
    } else if (open) {
      badge = { label: `${dueLabel} due`, tone: 'warn' };
    }

    const amount = isForeign && bill.totalTxn !== undefined
      ? formatMajorMoney(bill.totalTxn, ccy)
      : formatRupees(readMinor(bill.total, bill.totalMinor));

    return {
      id: bill.id, title: bill.supplierName, detail: `${bill.billNumber} · ${friendlyDate(bill.billDate)}`,
      amount, badge, tone: bill.status === 'voided' ? 'muted' : 'money',
    };
  });

  return { rows, total: data.totalBills };
}

export function paymentPage(data: z.infer<typeof paymentsSchema>): PurchasePage {
  if (data.hideCostAndMargin) {
    throw new ApiError('Supplier payments restricted', { kind: 'http', status: 403 });
  }

  const rows = data.payments.map((item): PurchaseEntry => ({
    id: item.id, title: item.supplierName, detail: `${item.voucherNo} · ${friendlyDate(item.paymentDate)}`,
    amount: formatRupees(readMinor(item.totalSettled, item.totalSettledMinor)),
    badge: item.status === 'voided' ? { label: 'Voided', tone: 'danger' } : { label: paymentModeLabel(item.paymentMode), tone: 'ok' },
    tone: item.status === 'voided' ? 'muted' : 'money',
  }));

  return { rows, total: data.totalPayments };
}

export function supplierInput(businessName: string, phone: string) {
  return createSupplierSchema.safeParse({ businessName: businessName.trim(), phone: phone.trim() || undefined });
}

export function nextPurchasePage(page: PurchasePage, offset: number) {
  const next = offset + page.rows.length;

  return next > offset && next < page.total ? next : undefined;
}
