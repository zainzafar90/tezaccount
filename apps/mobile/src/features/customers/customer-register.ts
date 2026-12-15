import { createCustomerSchema, updateCustomerSchema } from '@tezaccount/shared';
import { z } from 'zod';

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

export const customerDetailSchema = z.object({
  customer: customer.extend({
    totalBilled: z.number(),
    totalBilledMinor: minor,
    totalCollected: z.number(),
    totalCollectedMinor: minor,
    liveKhataToken: z.string().nullish(),
    invoices: z.array(z.object({
      id: z.string().uuid(),
      invoiceNumber: z.string(),
      invoiceDate: z.string(),
      total: z.number(),
      totalMinor: minor,
      balanceDue: z.number(),
      balanceDueMinor: minor,
    })),
    receipts: z.array(z.object({
      id: z.string().uuid(),
      voucherNo: z.string(),
      paymentDate: z.string(),
      paymentMode: z.string(),
      totalSettled: z.number(),
      totalSettledMinor: minor,
    })),
  }),
});

export type CustomerDetail = z.infer<typeof customerDetailSchema>['customer'];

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
