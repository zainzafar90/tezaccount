import { z } from 'zod';
import { VALID_CURRENCY_CODES } from './currencies.js';
import { exchangeRateInputSchema } from './fx-rate.js';
import { isoDateSchema } from './schemas.js';

const signedForeignMoneySchema = z.union([
  z.string().regex(/^-?\d+(\.\d{1,4})?$/, 'Expected signed decimal string'),
  z.number().finite().refine((v) => v !== 0 && Math.abs(v) <= 90_000_000_000_000, 'Expected non-zero finite amount'),
]);

const signedMinorStringSchema = z
  .string()
  .regex(/^-?\d+$/, 'Expected signed integer minor units')
  .refine((v) => v !== '0' && v !== '-0', 'Foreign balance cannot be zero');

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((code) => VALID_CURRENCY_CODES.has(code), 'Unsupported ISO-4217 currency code');

export const upsertExchangeRateSchema = z.object({
  currencyCode: currencyCodeSchema,
  effectiveDate: isoDateSchema,
  rateToBase: exchangeRateInputSchema,
  source: z.string().trim().max(32).default('manual'),
});

export const postFxRevaluationSchema = z.object({
  revaluationDate: isoDateSchema,
  accountCode: z.string().min(1),
  currencyCode: currencyCodeSchema,
  foreignBalanceMajor: signedForeignMoneySchema.optional(),
  foreignBalanceMinor: signedMinorStringSchema.optional(),
  balanceSide: z.enum(['debit', 'credit']).optional(),
  closingRate: exchangeRateInputSchema,
  businessUnitId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const runMonthEndRevaluationSchema = z.object({
  bankAndLcOnly: z.boolean().optional(),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  revaluationDate: isoDateSchema,
  reversalDate: isoDateSchema,
  closingRates: z.record(currencyCodeSchema, exchangeRateInputSchema).optional(),
  notes: z.string().trim().max(500).optional(),
});

export type UpsertExchangeRateInput = z.infer<typeof upsertExchangeRateSchema>;
export type PostFxRevaluationInput = z.infer<typeof postFxRevaluationSchema>;
export type RunMonthEndRevaluationInput = z.infer<typeof runMonthEndRevaluationSchema>;

export const fxPartyTypeSchema = z.enum(['supplier', 'customer']);
export const fxPartyModeSchema = z.enum(['preview', 'post', 'approval']);

export const fxPartyPolicySchema = z.object({
  partyType: fxPartyTypeSchema,
  previousMode: fxPartyModeSchema,
  mode: fxPartyModeSchema,
}).strict();

export const fxPartySelectionSchema = z.object({
  partyType: fxPartyTypeSchema,
  partyIds: z.array(z.string().uuid().toLowerCase()).min(1).max(100)
    .refine(ids => new Set(ids).size === ids.length, 'Choose each party once'),
  revaluationDate: isoDateSchema,
  reversalDate: isoDateSchema,
  closingRates: z.record(currencyCodeSchema, z.string().trim().max(20).refine(rate => exchangeRateInputSchema.safeParse(rate).success)),
  notes: z.string().trim().max(500).optional(),
}).strict().refine(input => input.reversalDate > input.revaluationDate, 'Choose a later reversal date');

export const fxPartySubmissionSchema = z.object({
  selection: fxPartySelectionSchema,
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();

export const fxPartyDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ id: z.string().uuid(), decision: z.literal('approve') }).strict(),
  z.object({ id: z.string().uuid(), decision: z.literal('reject'), reason: z.string().trim().min(1).max(500) }).strict(),
]);

export type FxPartyType = z.infer<typeof fxPartyTypeSchema>;
export type FxPartyMode = z.infer<typeof fxPartyModeSchema>;
export type FxPartyPolicy = z.infer<typeof fxPartyPolicySchema>;
export type FxPartySelection = z.infer<typeof fxPartySelectionSchema>;
export type FxPartySubmission = z.infer<typeof fxPartySubmissionSchema>;
export type FxPartyDecision = z.infer<typeof fxPartyDecisionSchema>;

export interface FxPartyPreview {
  mode: FxPartyMode;
  fingerprint: string;
  baseCurrency: string;
  branchId: string;
  rows: {
    partyId: string | null;
    partyName: string;
    currencyCode: string;
    closingRate: string;
    foreignBalance: string;
    historicalBase: string;
    closingBase: string;
    gainLoss: string;
  }[];
}

export interface FxPartyDesk {
  modes: Record<FxPartyType, FxPartyMode>;
  positions: {
    partyId: string;
    partyName: string;
    currencyCode: string;
    foreignBalance: string;
  }[];
  pending: {
    id: string;
    selection: FxPartySelection;
    preview: FxPartyPreview;
    own: boolean;
    canDecide: boolean;
  }[];
  canConfigure: boolean;
  canSubmit: boolean;
}
