import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import {
  auditLogs, messagingProfiles, messageTariffs, orgSubscriptions, organizations,
  withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import {
  messageChannels, type MessageChannel, type MessageTerms, type MessagingPreferences,
} from '@tezaccount/shared';
import { DomainError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { currentPackageContext, readMessageWallet, readPreferences } from './message-center.query.js';

export interface MessageActor {
  organizationId: string;
  actorId: string;
  idempotencyKey?: string;
}

export function messageChange(
  db: TezAccountDb, actor: MessageActor, entity: string, input: object,
  change: (tx: TezAccountTx) => Promise<Record<string, unknown>>
) {
  const { organizationId, actorId, idempotencyKey } = actor;

  if (!idempotencyKey?.trim() || idempotencyKey.length > 128) {
    throw new DomainError('A valid Idempotency-Key is required');
  }

  return withTenantTx(db, organizationId, async tx => {
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, scope: entity, requestPayload: { actorId, input }, idempotencyKey, statusCode: 200,
      execute: async () => {
        const [org] = await tx.select({ id: organizations.id }).from(organizations)
          .where(eq(organizations.id, organizationId)).for('no key update');

        if (!org) {
          throw new NotFoundError('Organization not found');
        }

        await tx.select({ id: orgSubscriptions.id }).from(orgSubscriptions)
          .where(eq(orgSubscriptions.organizationId, organizationId)).for('no key update');

        const changed = await change(tx);

        await tx.insert(auditLogs).values({
          organizationId, actorId, eventType: 'update', entityType: entity, diffJson: changed,
        });

        return changed;
      },
    });

    return { ...result, replayed };
  });
}

function checkVersion(actual: number, input: number) {
  if (input !== actual) {
    throw new StateConflictError('Messaging preferences or package terms changed. Refresh and try again.');
  }
}

async function saveProfile(tx: TezAccountTx, organizationId: string, version: number, preferences: MessagingPreferences) {
  const data = { version, preferences };

  await tx.insert(messagingProfiles).values({ organizationId, ...data })
    .onConflictDoUpdate({ target: messagingProfiles.organizationId, set: data });
}

export function saveMessagePreferences(
  db: TezAccountDb, actor: MessageActor, input: { version: number; preferences: MessagingPreferences }
) {
  return messageChange(db, actor, 'messaging_profile', input, async tx => {
    const { organizationId } = actor;
    const profile = await readPreferences(tx, organizationId);

    checkVersion(profile.version, input.version);

    const context = await currentPackageContext(tx, organizationId);

    for (const channel of messageChannels) {
      const pref = input.preferences[channel];
      const { terms } = await readMessageWallet(tx, organizationId, channel, input.preferences, context);

      if (pref.automaticPack && !terms?.packages.some(p => p.code === pref.automaticPack)) {
        throw new StateConflictError('Select a current package');
      }

      if (pref.postpaid && !terms?.postpaid) {
        throw new StateConflictError('Postpaid billing requires an eligible enterprise subscription');
      }
    }

    const version = profile.version + 1;

    await saveProfile(tx, organizationId, version, input.preferences);

    return { version, preferred: input.preferences.preferred, fallback: input.preferences.fallback };
  });
}

export function saveMessageTerms(
  db: TezAccountDb, actor: MessageActor, input: { channel: MessageChannel; version: number; terms: MessageTerms }
) {
  return messageChange(db, actor, 'message_tariff', input, async tx => {
    const { organizationId, actorId } = actor;
    const { channel, terms } = input;
    const profile = await readPreferences(tx, organizationId);
    const context = await currentPackageContext(tx, organizationId);
    const current = await readMessageWallet(tx, organizationId, channel, profile.preferences, context);

    checkVersion(current.termsVersion, input.version);

    if (context.planCode !== terms.planCode || context.currency !== terms.currency) {
      throw new StateConflictError('Subscription or currency changed');
    }

    if (terms.postpaid && terms.planCode !== 'enterprise_all_unlocked') {
      throw new DomainError('Postpaid billing requires an enterprise subscription');
    }

    const version = input.version + 1;
    const prefs = profile.preferences[channel];
    const oldPack = current.terms?.packages.find(p => p.code === prefs.automaticPack);
    const nextPack = terms.packages.find(p => p.code === prefs.automaticPack);
    const consent = {
      ...prefs,
      automaticPack: oldPack && isDeepStrictEqual(oldPack, nextPack) ? prefs.automaticPack : null,
      postpaid: prefs.postpaid && isDeepStrictEqual(current.terms?.postpaid, terms.postpaid),
    };

    await tx.insert(messageTariffs).values({ organizationId, channel, actorId, version, terms });
    await saveProfile(tx, organizationId, profile.version + 1, { ...profile.preferences, [channel]: consent });

    return { channel, version };
  });
}
