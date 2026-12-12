import { z } from 'zod';
import { isoDateSchema } from './schemas.js';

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
