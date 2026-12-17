import { z } from 'zod';
import { divisionSliceSchema, journalLineSchema, statementRowSchema } from '../../design/statement-period';

const orgSchema = z.object({ currency: z.string().optional() }).optional();
const supplierContactSchema = z.object({
  id: z.string(),
  name: z.string(),
  accountNumber: z.string().default(''),
  phone: z.string().default(''),
  address: z.string().optional(),
});

export const supplierBillDetailSchema = z.object({
  org: orgSchema,
  bill: z.object({
    id: z.string(),
    docType: z.enum(['VI', 'VC']),
    billNumber: z.string(),
    billDate: z.string(),
    dueDate: z.string().nullable(),
    status: z.string(),
    currencyCode: z.string().default('PKR'),
    exchangeRate: z.number().default(1),
    shipmentRef: z.string().nullish(),
    reference: z.string().default(''),
    notes: z.string().default(''),
    totalTxn: z.number(),
    balanceDueTxn: z.number(),
    subtotal: z.number(),
    tax: z.number(),
    total: z.number(),
    paid: z.number(),
    credited: z.number().default(0),
    balanceDue: z.number(),
  }),
  supplier: supplierContactSchema,
  lines: z.array(z.object({
    productCode: z.string().default(''),
    productName: z.string(),
    lotCode: z.string().nullish(),
    supplierWarrantyUntil: z.string().nullish(),
    shelfExpiryDate: z.string().nullish(),
    qty: z.number(),
    unitCost: z.number(),
    lineTotal: z.number(),
  })),
  expenseLines: z.array(z.object({
    accountCode: z.string().default(''),
    accountName: z.string(),
    description: z.string().nullish(),
    amount: z.number(),
    tax: z.number().default(0),
  })),
  slices: z.array(divisionSliceSchema).default([]),
  journalLines: z.array(journalLineSchema).default([]),
});

export const supplierPaymentDetailSchema = z.object({
  org: orgSchema,
  payment: z.object({
    id: z.string(),
    voucherNo: z.string(),
    docType: z.string(),
    status: z.string().optional(),
    paymentDate: z.string(),
    currencyCode: z.string().default('PKR'),
    exchangeRate: z.number().default(1),
    cashAmountTxn: z.number(),
    realizedFxGainLoss: z.number().default(0),
    bankCode: z.string().default(''),
    bankName: z.string().default(''),
    paymentMode: z.string(),
    allocationMode: z.string().optional(),
    reference: z.string().default(''),
    notes: z.string().default(''),
    cashAmount: z.number(),
    whtAmount: z.number().default(0),
    totalSettled: z.number(),
    unallocated: z.number().default(0),
  }),
  supplier: supplierContactSchema,
  allocations: z.array(z.object({
    billId: z.string().optional(),
    billNumber: z.string(),
    unitName: z.string().default('General'),
    allocated: z.number(),
  })),
  journalLines: z.array(journalLineSchema).default([]),
});

export const supplierStatementSchema = z.object({
  org: orgSchema,
  fromDate: z.string().nullable(),
  toDate: z.string().nullable(),
  detailed: z.boolean(),
  supplier: z.object({
    id: z.string(),
    accountNumber: z.string(),
    name: z.string(),
    phone: z.string(),
    currencyCode: z.string().optional(),
  }),
  broughtForward: z.number(),
  totalDebit: z.number(),
  totalCredit: z.number(),
  closingBalance: z.number(),
  rows: z.array(statementRowSchema),
  openByUnit: z.array(z.object({
    unitId: z.string(),
    unitName: z.string(),
    remaining: z.number(),
  })).default([]),
  openByCurrency: z.array(z.object({
    currencyCode: z.string(),
    remainingTxn: z.number(),
    remainingBase: z.number(),
  })).default([]),
});

export type SupplierBillDetail = z.infer<typeof supplierBillDetailSchema>;
export type SupplierPaymentDetail = z.infer<typeof supplierPaymentDetailSchema>;
export type SupplierStatement = z.infer<typeof supplierStatementSchema>;
