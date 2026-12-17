import { createCustomerSchema, updateCustomerSchema } from '@tezaccount/shared';
import { z } from 'zod';
import { statementRowSchema } from '../../design/statement-period';

const minor = z.string().regex(/^-?\d+$/).optional();
const customer = z.object({
  id: z.string().uuid(),
  businessName: z.string(),
  phone: z.string(),
  openReceivable: z.number(),
  openReceivableMinor: minor,
});

export const customerKhataSchema = z.object({
  totalCustomers: z.number().int().nonnegative(),
  summary: z.object({ youWillGet: z.number(), youWillGetMinor: minor }),
  customers: z.array(customer),
});

export type CustomerPage = z.infer<typeof customerKhataSchema>;

export const customerDirectorySchema = z.object({
  totalCustomers: z.number().int().nonnegative(),
  totalOpenBalance: z.number(),
  totalOpenBalanceMinor: minor,
  customers: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    phone: z.string(),
    openBalance: z.number(),
    openBalanceMinor: minor,
  })),
}).transform((data): CustomerPage => ({
  totalCustomers: data.totalCustomers,
  summary: { youWillGet: data.totalOpenBalance, youWillGetMinor: data.totalOpenBalanceMinor },
  customers: data.customers.map((row) => ({
    id: row.id,
    businessName: row.name,
    phone: row.phone,
    openReceivable: row.openBalance,
    openReceivableMinor: row.openBalanceMinor,
  })),
}));

const openUnitSchema = z.object({
  unitId: z.string(),
  unitName: z.string(),
  remaining: z.number(),
});

const claimSchema = z.object({
  id: z.string(),
  claimNumber: z.string(),
  claimDate: z.string(),
  productName: z.string(),
  businessUnitName: z.string(),
  resolution: z.string(),
  approvedAmount: z.number(),
  reason: z.string(),
  interUnitClearings: z.array(z.object({
    fromUnitName: z.string(),
    toUnitName: z.string(),
    amount: z.number(),
  })),
});

export const customerDetailSchema = z.object({
  customer: customer.extend({
    accountNumber: z.string().optional(),
    totalBilled: z.number(),
    totalBilledMinor: minor,
    totalCollected: z.number(),
    totalCollectedMinor: minor,
    liveKhataToken: z.string().nullish(),
    openByUnit: z.array(openUnitSchema).optional(),
    invoices: z.array(z.object({
      id: z.string().uuid(),
      invoiceNumber: z.string(),
      invoiceDate: z.string(),
      status: z.string().optional(),
      total: z.number(),
      totalMinor: minor,
      balanceDue: z.number(),
      balanceDueMinor: minor,
      unitSlices: z.array(z.object({
        businessUnitId: z.string(),
        businessUnitName: z.string().optional(),
        original: z.number(),
        remaining: z.number(),
      })).optional(),
    })),
    receipts: z.array(z.object({
      id: z.string().uuid(),
      voucherNo: z.string(),
      paymentDate: z.string(),
      paymentMode: z.string(),
      allocationMode: z.string().optional(),
      totalSettled: z.number(),
      totalSettledMinor: minor,
      allocations: z.array(z.object({
        businessUnitName: z.string(),
        allocated: z.number(),
      })).optional(),
    })),
    claims: z.array(claimSchema).optional(),
  }),
});

export type CustomerDetail = z.infer<typeof customerDetailSchema>['customer'];

export const customerStatementSchema = z.object({
  org: z.object({ currency: z.string().optional() }).optional(),
  fromDate: z.string().nullable(),
  toDate: z.string().nullable(),
  detailed: z.boolean(),
  customer: z.object({
    id: z.string(),
    accountNumber: z.string(),
    name: z.string(),
    phone: z.string(),
  }),
  broughtForward: z.number(),
  totalDebit: z.number(),
  totalCredit: z.number(),
  closingBalance: z.number(),
  rows: z.array(statementRowSchema),
  openByUnit: z.array(openUnitSchema),
});

export type CustomerStatement = z.infer<typeof customerStatementSchema>;

export function customerPath(search: string, offset: number, khata: boolean, id?: string) {
  const params = new URLSearchParams({ q: search.trim(), limit: '30', offset: String(offset) });

  if (khata) {
    return `/api/khata/overview?slim=1&${params.toString()}`;
  }

  if (id) {
    params.set('customerId', id);
  }

  return `/api/sales/customers?${params.toString()}`;
}

export function nextCustomerPage(page: CustomerPage, offset: number) {
  const next = offset + page.customers.length;

  return next > offset && next < page.totalCustomers ? next : undefined;
}

export function customerInput(name: string, phone: string, editing: boolean) {
  const fields = { businessName: name.trim(), phone: phone.trim() };

  if (editing) {
    return updateCustomerSchema.safeParse(fields);
  }

  return createCustomerSchema.safeParse(fields);
}
