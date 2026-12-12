import { z } from 'zod';

export const messageChannels = ['sms', 'whatsapp'] as const;
export const messageRoutes = ['managed', 'personal', 'whatsapp'] as const;
export const messageTriggers = ['invoice', 'receipt', 'balance', 'overdue', 'order', 'dispatch', 'claim', 'warranty', 'custom'] as const;

const count = z.number().int().min(0).max(100_000_000);
const units = count.min(1);
const minor = z.string().regex(/^(0|[1-9]\d{0,13})$/);
const reference = z.string().trim().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{1,79}$/);
const channel = z.enum(messageChannels);
const route = z.enum(messageRoutes);
const version = z.number().int().min(0).max(2_000_000_000);

const wallet = z.strictObject({
  threshold: count,
  automaticPack: reference.nullable(),
  postpaid: z.boolean(),
});

export const messagingPreferencesSchema = z.strictObject({
  preferred: route.nullable(),
  fallback: route.nullable(),
  sms: wallet,
  whatsapp: wallet,
  templates: z.array(z.strictObject({
    event: z.enum(messageTriggers),
    language: z.enum(['en', 'roman', 'ur']),
    mode: z.enum(['manual', 'automatic']),
    body: z.string().trim().min(1).max(1600),
  })).max(messageTriggers.length * 3),
}).refine(p => p.preferred ? p.fallback !== p.preferred : !p.fallback)
  .refine(p => new Set(p.templates.map(t => t.event + '/' + t.language)).size === p.templates.length);

export const saveMessagingPreferencesSchema = z.strictObject({ version, preferences: messagingPreferencesSchema });

export const messageTermsSchema = z.strictObject({
  planCode: reference,
  currency: z.string().regex(/^[A-Z]{3}$/),
  monthly: count,
  rolloverMonths: z.number().int().min(0).max(12),
  packages: z.array(z.strictObject({
    code: reference,
    credits: units,
    priceMinor: minor,
    validDays: z.number().int().min(1).max(3650),
  })).max(24),
  postpaid: z.strictObject({ monthlyLimit: units, unitPriceMinor: minor.max(9) }).nullable(),
}).refine(t => new Set(t.packages.map(p => p.code)).size === t.packages.length);

export const saveMessageTermsSchema = z.strictObject({ version, channel, terms: messageTermsSchema });

const evidence = { channel, reference, termsVersion: version.min(1) };
const validDays = z.number().int().min(1).max(3650);

export const messageBillingSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...evidence, kind: z.literal('allowance'), month: z.string().regex(/^\d{4}-\d{2}$/) }),
  z.strictObject({ ...evidence, kind: z.literal('prepaid'), paidOn: z.iso.date(), code: reference, paidMinor: minor }),
  z.strictObject({ ...evidence, kind: z.literal('promotion'), units, validDays }),
  z.strictObject({ ...evidence, kind: z.literal('adjustment'), units, direction: z.literal('credit'), validDays }),
  z.strictObject({ ...evidence, kind: z.literal('debit'), units }),
  z.strictObject({ channel, reference, termsVersion: version, kind: z.literal('hold'), route, units }),
  z.strictObject({ channel, reference, kind: z.literal('resolve'), outcome: z.enum(['delivered', 'failed']) }),
]);

export type MessageBilling = z.infer<typeof messageBillingSchema>;
export type MessageTerms = z.infer<typeof messageTermsSchema>;
export type MessagingPreferences = z.infer<typeof messagingPreferencesSchema>;
export type MessageChannel = typeof messageChannels[number];
export type MessageRoute = typeof messageRoutes[number];
export type MessageTemplate = MessagingPreferences['templates'][number];

export const defaultMessagingPreferences: MessagingPreferences = {
  preferred: null, fallback: null, templates: [],
  sms: { threshold: 0, automaticPack: null, postpaid: false },
  whatsapp: { threshold: 0, automaticPack: null, postpaid: false },
};

export interface MessageWallet {
  terms: MessageTerms | null;
  termsVersion: number;
  balance: number;
  expiring: { units: number; expiresOn: string }[];
  postpaidUsed: number;
  postpaidHeld: number;
  held: number;
  low: boolean;
  suggestedPack: string | null;
}

export interface MessagingCenter {
  asOf: string;
  planCode: string;
  currency: string;
  version: number;
  preferences: MessagingPreferences;
  wallets: Record<MessageChannel, MessageWallet>;
  billingAdmin: boolean;
}

export interface MessageHistory {
  rows: {
    id: string;
    reference: string;
    kind: Exclude<MessageBilling['kind'], 'resolve'>;
    resolvedOn: string | null;
    outcome: 'delivered' | 'failed' | null;
    route: MessageRoute | null;
    credits: number;
    units: number;
    postpaid: number;
    amountMinor: string;
    currency: string;
    date: string;
    expiresOn: string | null;
  }[];
  total: number;
}
