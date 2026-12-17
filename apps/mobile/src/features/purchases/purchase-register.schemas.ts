import { z } from 'zod';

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
    docType: z.enum(['VI', 'VC']).optional(),
    billNumber: z.string(),
    billDate: z.string(),
    currencyCode: z.string().optional(),
    exchangeRate: z.number().optional(),
    shipmentRef: z.string().nullish(),
    reference: z.string().optional(),
    notes: z.string().optional(),
    totalTxn: z.number().optional(),
    balanceDueTxn: z.number().optional(),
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
    bankName: z.string().optional(),
    currencyCode: z.string().optional(),
    cashAmountTxn: z.number().optional(),
    whtAmount: z.number().optional(),
    unallocated: z.number().optional(),
    allocatedBills: z.array(z.string()).optional(),
    divisions: z.array(z.string()).optional(),
    reference: z.string().optional(),
    notes: z.string().optional(),
    totalSettled: z.number(),
    totalSettledMinor: minor,
  })),
});
