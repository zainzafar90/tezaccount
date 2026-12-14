import { and, desc, eq, gt, sql } from 'drizzle-orm';
import {
  messageBalances as balances, messageCredits as credits, messageTariffs as tariffs, messageOutcomes as outcomes, messagingProfiles as profiles,
  organizations, outboundMessages as messages, withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import {
  defaultMessagingPreferences, messageTermsSchema, messagingPreferencesSchema,
  type MessageChannel, type MessagingCenter, type MessageWallet, type MessagingPreferences,
} from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { resolveOrgEntitlementsTx } from '../reports/report-entitlements.js';
import { karachiPeriod } from '../../infra/karachi-period.js';

export async function readPreferences(tx: TezAccountTx, organizationId: string) {
  const [profile] = await tx.select().from(profiles).where(eq(profiles.organizationId, organizationId));

  return {
    version: profile?.version ?? 0,
    preferences: profile?.preferences ? messagingPreferencesSchema.parse(profile.preferences) : defaultMessagingPreferences,
  };
}

export async function currentPackageContext(tx: TezAccountTx, organizationId: string) {
  const [org] = await tx.select({ currency: organizations.baseCurrency }).from(organizations).where(eq(organizations.id, organizationId));

  if (!org) {
    throw new NotFoundError('Organization not found');
  }

  const { planCode } = await resolveOrgEntitlementsTx(tx, organizationId);

  return { currency: org.currency, planCode, asOf: todayIsoDate() };
}

export async function readMessageWallet(
  tx: TezAccountTx, organizationId: string, channel: MessageChannel, preferences: MessagingPreferences,
  context: Awaited<ReturnType<typeof currentPackageContext>>
): Promise<MessageWallet> {
  const [catalog] = await tx.select().from(tariffs)
    .where(and(eq(tariffs.organizationId, organizationId), eq(tariffs.channel, channel)))
    .orderBy(desc(tariffs.version)).limit(1);
  const listed = catalog ? messageTermsSchema.parse(catalog.terms) : null;
  const terms = listed?.planCode === context.planCode && listed.currency === context.currency ? listed : null;
  const expiring = await tx.select({ expiresOn: balances.expiresOn, units: balances.units }).from(balances)
    .where(and(eq(balances.organizationId, organizationId), eq(balances.channel, channel),
      gt(balances.expiresOn, context.asOf), gt(balances.units, 0)))
    .orderBy(balances.expiresOn);
  const from = context.asOf.slice(0, 7) + '-01';
  const [month] = await tx.select({
    used: sql<string>`coalesce(sum(${credits.postpaid}) filter (where ${outcomes.outcome} = 'delivered' and ${outcomes.resolvedOn} >= ${from}), 0)`,
    pending: sql<string>`coalesce(sum(${credits.postpaid}) filter (where ${outcomes.outcome} is null), 0)`,
    held: sql<string>`coalesce(sum(-${credits.credits}) filter (where ${outcomes.outcome} is null), 0)`,
  }).from(credits).leftJoin(outcomes, and(eq(outcomes.creditId, credits.id), eq(outcomes.organizationId, credits.organizationId)))
    .where(and(eq(credits.organizationId, organizationId), eq(credits.channel, channel), eq(credits.kind, 'hold')));
  const balance = expiring.reduce((sum, group) => sum + group.units, 0);
  const preference = preferences[channel];
  const low = balance <= preference.threshold;
  const suggested = low && terms?.packages.find(pack => pack.code === preference.automaticPack);

  return {
    terms, termsVersion: catalog?.version ?? 0, expiring, balance, low, postpaidUsed: Number(month?.used ?? 0),
    held: Number(month?.held ?? 0), postpaidHeld: Number(month?.pending ?? 0), suggestedPack: suggested ? suggested.code : null,
  };
}

export function getMessageCenter(db: TezAccountDb, organizationId: string, billingAdmin: boolean): Promise<MessagingCenter> {
  return withTenantTx(db, organizationId, async tx => {
    const profile = await readPreferences(tx, organizationId);
    const context = await currentPackageContext(tx, organizationId);
    const sms = await readMessageWallet(tx, organizationId, 'sms', profile.preferences, context);
    const whatsapp = await readMessageWallet(tx, organizationId, 'whatsapp', profile.preferences, context);

    return { ...profile, ...context, wallets: { sms, whatsapp }, billingAdmin };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export function messageHistory(db: TezAccountDb, organizationId: string, channel: MessageChannel, offset: number) {
  return withTenantTx(db, organizationId, async tx => {
    const where = and(eq(credits.organizationId, organizationId), eq(credits.channel, channel));
    const [count] = await tx.select({ total: sql<number>`count(*)::int` }).from(credits).where(where);
    const entries = await tx.select({ e: credits, outcome: outcomes.outcome, resolvedOn: outcomes.resolvedOn }).from(credits)
      .leftJoin(outcomes, and(eq(outcomes.creditId, credits.id), eq(outcomes.organizationId, credits.organizationId)))
      .where(where).orderBy(desc(credits.createdAt), desc(credits.id)).limit(25).offset(offset);

    return {
      total: count?.total ?? 0,
      rows: entries.map(({ e, outcome, resolvedOn }) => ({
        outcome, resolvedOn,
        id: e.id, reference: e.reference, kind: e.kind, route: e.route, units: e.units, credits: outcome === 'failed' ? 0 : e.credits,
        postpaid: outcome === 'failed' ? 0 : e.postpaid, amountMinor: outcome === 'failed' ? '0' : e.amountMinor.toString(), currency: e.currency,
        date: e.date, expiresOn: e.expiresOn,
      })),
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

interface SmsFilters {
  recipient?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  limit: number;
  offset: number;
}

export function querySmsLog(db: TezAccountDb, organizationId: string, filters: SmsFilters) {
  return withTenantTx(db, organizationId, async tx => {
    const scope = and(eq(messages.organizationId, organizationId), eq(messages.channel, 'sms'));
    const where = and(
      scope,
      karachiPeriod(messages.createdAt, filters),
      filters.status ? eq(messages.status, filters.status) : undefined,
      filters.recipient ? sql`strpos(lower(${messages.recipient}), lower(${filters.recipient})) > 0` : undefined
    );
    const statuses = await tx.selectDistinct({ status: messages.status }).from(messages).where(scope).orderBy(messages.status);
    const [count] = await tx.select({ total: sql<number>`count(*)::int` }).from(messages).where(where);
    const rows = await tx.select({
      id: messages.id, recipient: messages.recipient, status: messages.status,
      createdAt: messages.createdAt, sentAt: messages.sentAt,
    }).from(messages).where(where).orderBy(desc(messages.createdAt), messages.id).limit(filters.limit).offset(filters.offset);

    return {
      statuses: statuses.map(row => row.status), total: count?.total ?? 0,
      rows: rows.map(row => ({
        id: row.id, recipient: row.recipient, status: row.status,
        createdAt: row.createdAt.toISOString(), sentAt: row.sentAt?.toISOString() ?? null,
      })),
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
