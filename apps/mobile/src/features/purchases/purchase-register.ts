import { createSupplierSchema } from '@tezaccount/shared';
import { z } from 'zod';
import { ApiError } from '../../core/api-error';
import { documentStatusLabel, documentStatusTone, paymentModeLabel } from '../../design/document-labels';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees, readMinor } from '../../design/money';
import type { RowTone } from '../../design/register';
import type { Badge } from '../../design/status-badge';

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

const minor = z.string().regex(/^-?\d+$/).nullish();
const party = z.object({ id: z.uuid(), supplierName: z.string(), status: z.string() });

export const suppliersSchema = z.object({
  totalSuppliers: z.number(),
  showBalance: z.boolean(),
  totalPayables: z.number(),
  totalPayablesMinor: minor,
  suppliers: z.array(z.object({
    id: z.uuid(),
    businessName: z.string(),
    accountNumber: z.string(),
    phone: z.string().nullable(),
    mobile: z.string().nullable(),
    status: z.string(),
    balanceDue: z.number(),
    balanceDueMinor: minor,
  })),
});

export const billsSchema = z.object({
  hideCostAndMargin: z.boolean(),
  totalBills: z.number(),
  bills: z.array(party.extend({
    billNumber: z.string(),
    billDate: z.string(),
    total: z.number(),
    totalMinor: minor,
    balanceDue: z.number(),
    balanceDueMinor: minor,
  })),
});

export const paymentsSchema = z.object({
  hideCostAndMargin: z.boolean(),
  totalPayments: z.number(),
  payments: z.array(party.extend({
    voucherNo: z.string(),
    paymentDate: z.string(),
    paymentMode: z.string(),
    totalSettled: z.number(),
    totalSettledMinor: minor,
  })),
});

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
    const balance = readMinor(bill.balanceDue, bill.balanceDueMinor);
    const open = balance > 0n && bill.status !== 'voided' && bill.status !== 'draft';
    const badge: Badge = open
      ? { label: `${formatRupees(balance)} due`, tone: 'warn' }
      : { label: documentStatusLabel(bill.status), tone: documentStatusTone(bill.status) };

    return {
      id: bill.id, title: bill.supplierName, detail: `${bill.billNumber} · ${friendlyDate(bill.billDate)}`,
      amount: formatRupees(readMinor(bill.total, bill.totalMinor)), badge, tone: bill.status === 'voided' ? 'muted' : 'money',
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
