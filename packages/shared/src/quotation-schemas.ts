import { z } from 'zod';
import { PAYMENT_MODES } from './enums.js';
import { decimalMoneySchema, isoDateSchema, minQtySchema, positiveMoneySchema } from './schemas.js';

export const quotationEditLineSchema = z.object({
  productId: z.string().uuid(),
  businessUnitId: z.string().uuid().optional(),
  qty: minQtySchema,
  unitPriceMajor: decimalMoneySchema.optional(),
  discountPct: z.number().min(0).max(100).default(0),
  taxRatePct: z.number().min(0).max(100).default(0),
});

export const updateQuotationSchema = z.object({
  expectedVersion: z.number().int().positive(),
  customerId: z.string().uuid(),
  salespersonId: z.string().uuid().nullable().optional(),
  docDate: isoDateSchema,
  dueDate: isoDateSchema.nullable().optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  lines: z.array(quotationEditLineSchema).min(1).max(50),
});

export const approveQuotationSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  invoiceDate: isoDateSchema.optional(),
  dueDate: isoDateSchema.optional(),
  overrideCreditLimit: z.boolean().default(false),
  inlineReceipt: z
    .object({
      amountMajor: positiveMoneySchema,
      paymentMode: z.enum(PAYMENT_MODES).default('cash'),
      bankAccountCode: z.string().min(2).max(24).optional(),
      reference: z.string().max(120).optional(),
    })
    .optional(),
});

export const switchActiveOrganizationSchema = z.object({
  organizationId: z.string().uuid(),
});

export type UpdateQuotationInput = z.infer<typeof updateQuotationSchema>;
export type ApproveQuotationInput = z.infer<typeof approveQuotationSchema>;

const control = z.object({
  mode: z.enum(['strict', 'warning', 'approval']),
  toleranceBps: z.number().int().min(0).max(10000),
}).strict();
const uuid = z.string().uuid();
const version = z.number().int().min(0);

export const billingPolicySchema = z.object({ version, quantity: control, price: control }).strict();
export const billingTermsSchema = z.object({
  lineId: uuid, qty: z.string().regex(/^\d{1,10}(?:\.\d{1,4})?$/),
  unitPrice: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/),
}).strict();
export const billingActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('request'), quoteVersion: version, policyVersion: version,
    reason: z.string().trim().min(1).max(400), acknowledged: z.boolean(),
    lines: z.array(billingTermsSchema).min(1).max(100),
  }).strict(),
  z.object({ action: z.enum(['approve', 'reject', 'withdraw']), requestId: uuid }).strict(),
  z.object({ action: z.literal('invoice'), requestId: uuid, invoiceDate: isoDateSchema }).strict(),
  z.object({ action: z.literal('order'), requestId: uuid }).strict(),
]);

export type BillingPolicy = z.infer<typeof billingPolicySchema>;
export type BillingAction = z.infer<typeof billingActionSchema>;
export type BillingTerms = z.infer<typeof billingTermsSchema>;
export type BillingState = 'pending' | 'authorized' | 'rejected' | 'applied';

export const defaultBillingPolicy: BillingPolicy = {
  version: 0, quantity: { mode: 'strict', toleranceBps: 0 }, price: { mode: 'strict', toleranceBps: 0 },
};
