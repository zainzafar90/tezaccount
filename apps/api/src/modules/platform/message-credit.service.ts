import { and, eq, inArray, sql } from 'drizzle-orm';
import { addDaysIso } from '@tezaccount/accounting-core';
import { messageBalances, messageCredits, messageTariffs, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import {
  deliveryChannel, messageTermsSchema, minorStringToBigInt, quoteMessageUsage,
  type MessageBilling, type MessageWallet, type MessagingPreferences,
} from '@tezaccount/shared';
import { DomainError, StateConflictError } from '../../infra/errors.js';
import { currentPackageContext, readMessageWallet, readPreferences } from './message-center.query.js';
import { resolveMessageHold } from './message-outcome.service.js';
import { messageChange, type MessageActor } from './message-center.service.js';

function monthlyExpiry(date: string, rolloverMonths: number) {
  const boundary = new Date(date.slice(0, 7) + '-01T00:00:00Z');

  boundary.setUTCMonth(boundary.getUTCMonth() + 1 + rolloverMonths);

  return boundary.toISOString().slice(0, 10);
}

async function paidPackageTerms(
  tx: TezAccountTx, organizationId: string, input: Extract<MessageBilling, { kind: 'prepaid' }>, today: string
) {
  const { channel, termsVersion, paidOn } = input;
  const [original, next] = await tx.select({
    version: messageTariffs.version, terms: messageTariffs.terms,
    day: sql<string>`to_char(${messageTariffs.createdAt} AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD')`,
  }).from(messageTariffs).where(and(
    eq(messageTariffs.organizationId, organizationId),
    eq(messageTariffs.channel, channel),
    inArray(messageTariffs.version, [termsVersion, termsVersion + 1])
  )).orderBy(messageTariffs.version);

  if (!original || original.version !== termsVersion || paidOn < original.day || paidOn > today || (next && paidOn > next.day)) {
    throw new StateConflictError('Check the payment date and recorded agreement version');
  }

  return messageTermsSchema.parse(original.terms);
}

function creditEvent(
  input: Exclude<MessageBilling, { kind: 'resolve' }>, date: string, wallet: MessageWallet, preferences: MessagingPreferences,
  currency: string
) {
  const { terms } = wallet;

  const personal = input.kind === 'hold' && input.route === 'personal';

  if (wallet.termsVersion !== input.termsVersion || (!personal && input.termsVersion === 0)) {
    throw new StateConflictError('A current package agreement is required');
  }

  const evidence = {
    channel: input.channel, termsVersion: input.termsVersion || null, date, reference: input.reference, kind: input.kind,
    currency, amountMinor: 0n, allowanceMonth: null as string | null, pack: null as string | null,
    postpaid: 0, deductions: [] as MessageWallet['expiring'], expiresOn: null as string | null, route: null as string | null,
  };

  if (input.kind === 'debit' || input.kind === 'hold') {
    const usage = input.kind === 'hold';
    const route = usage ? input.route : 'managed';

    if (usage && (deliveryChannel(route) !== input.channel || ![preferences.preferred, preferences.fallback].includes(route))) {
      throw new StateConflictError('Delivery route is disabled or incompatible with the channel');
    }

    const quote = quoteMessageUsage(wallet, usage && preferences[input.channel].postpaid, input.units, route);

    if (!quote) {
      throw new StateConflictError('Insufficient message credits or postpaid limit');
    }

    return {
      ...evidence, ...quote, amountMinor: minorStringToBigInt(quote.amountMinor), units: input.units, route: usage ? route : null,
    };
  }

  if (!terms) {
    throw new StateConflictError('Grant requires current package terms');
  }

  if (input.kind === 'allowance') {
    if (input.month !== date.slice(0, 7) || !terms.monthly) {
      throw new DomainError('Monthly allowance is unavailable for this period');
    }

    return {
      ...evidence, credits: terms.monthly, units: terms.monthly, allowanceMonth: input.month,
      expiresOn: monthlyExpiry(date, terms.rolloverMonths),
    };
  }

  if (input.kind === 'prepaid') {
    const pack = terms.packages.find(p => p.code === input.code);

    if (!pack || pack.priceMinor !== input.paidMinor) {
      throw new DomainError('Payment does not match the package');
    }

    return {
      ...evidence, credits: pack.credits, units: pack.credits, amountMinor: minorStringToBigInt(pack.priceMinor),
      pack: pack.code, expiresOn: addDaysIso(date, pack.validDays),
    };
  }

  return { ...evidence, credits: input.units, units: input.units, expiresOn: addDaysIso(date, input.validDays) };
}

async function applyCreditEvent(tx: TezAccountTx, organizationId: string, event: ReturnType<typeof creditEvent>) {
  const { channel, credits, expiresOn } = event;
  const buckets = messageBalances;

  if (expiresOn) {
    await tx.insert(buckets).values({ channel, organizationId, expiresOn, units: credits })
      .onConflictDoUpdate({
        target: [buckets.organizationId, buckets.channel, buckets.expiresOn],
        set: { units: sql`${buckets.units} + ${credits}` },
      });
  }

  for (const deduction of event.deductions) {
    const changed = await tx.update(buckets).set({ units: sql`${buckets.units} - ${deduction.units}` })
      .where(and(eq(buckets.organizationId, organizationId), eq(buckets.channel, channel),
        eq(buckets.expiresOn, deduction.expiresOn), sql`${buckets.units} >= ${deduction.units}`))
      .returning({ units: buckets.units });

    if (!changed.length) {
      throw new StateConflictError('Credits changed while recording this event');
    }
  }
}

export function postBillingEntry(db: TezAccountDb, actor: MessageActor, input: MessageBilling) {
  return messageChange(db, actor, 'message_credit', input, async tx => {
    if (input.kind === 'resolve') {
      return resolveMessageHold(tx, actor, input);
    }

    const { organizationId, actorId } = actor;
    const { preferences } = await readPreferences(tx, organizationId);
    const context = await currentPackageContext(tx, organizationId);
    const wallet = await readMessageWallet(tx, organizationId, input.channel, preferences, context);
    const paid = input.kind === 'prepaid' ? await paidPackageTerms(tx, organizationId, input, context.asOf) : null;
    const applicable = paid ? { ...wallet, terms: paid, termsVersion: input.termsVersion } : wallet;
    const date = input.kind === 'prepaid' ? input.paidOn : context.asOf;
    const event = creditEvent(input, date, applicable, preferences, paid?.currency ?? context.currency);
    const expired = event.expiresOn && event.expiresOn <= context.asOf;
    const balance = wallet.balance + (expired ? 0 : event.credits);

    if (balance + wallet.held > 1_000_000_000) {
      throw new DomainError('Message credit balance limit exceeded');
    }

    const [saved] = await tx.insert(messageCredits).values({ organizationId, actorId, ...event })
      .onConflictDoNothing().returning({ id: messageCredits.id });

    if (!saved) {
      throw new StateConflictError('Reference or allowance month already recorded');
    }

    if (!expired) {
      await applyCreditEvent(tx, organizationId, event);
    }

    return {
      id: saved.id, kind: input.kind, channel: input.channel, balance,
      postpaid: event.postpaid, amountMinor: event.amountMinor.toString(),
    };
  });
}
