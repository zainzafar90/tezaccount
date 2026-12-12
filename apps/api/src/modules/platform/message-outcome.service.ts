import { and, eq, sql } from 'drizzle-orm';
import { messageCreditMachine, transition } from '@tezaccount/accounting-core';
import { messageBalances, messageCredits, messageOutcomes, type TezAccountTx } from '@tezaccount/db';
import type { MessageBilling } from '@tezaccount/shared';
import { NotFoundError, StateConflictError } from '../../infra/errors.js';
import { todayIsoDate } from '../../infra/tenant-context.js';
import type { MessageActor } from './message-center.service.js';

export async function resolveMessageHold(
  tx: TezAccountTx, { organizationId, actorId }: MessageActor, input: Extract<MessageBilling, { kind: 'resolve' }>
) {
  const { channel, reference } = input;
  const [hold] = await tx.select().from(messageCredits)
    .where(and(eq(messageCredits.organizationId, organizationId), eq(messageCredits.channel, channel),
      eq(messageCredits.reference, reference), eq(messageCredits.kind, 'hold'))).for('update');

  if (!hold) {
    throw new NotFoundError('Credit reservation not found');
  }

  const [previous] = await tx.select().from(messageOutcomes)
    .where(and(eq(messageOutcomes.organizationId, organizationId), eq(messageOutcomes.creditId, hold.id)));
  const decision = transition(messageCreditMachine, previous?.outcome ?? 'held',
    input.outcome === 'delivered' ? 'CONFIRM_DELIVERY' : 'CONFIRM_FAILURE', undefined);

  if (decision.to === 'held') {
    throw new StateConflictError('Invalid delivery evidence');
  }

  const today = todayIsoDate();
  const [result] = await tx.insert(messageOutcomes)
    .values({ organizationId, actorId, creditId: hold.id, resolvedOn: today, outcome: decision.to })
    .onConflictDoNothing().returning({ id: messageOutcomes.creditId });

  if (!result) {
    throw new StateConflictError('Delivery already reconciled');
  }

  if (decision.effects.includes('RESTORE_CREDITS')) {
    for (const deduction of hold.deductions) {
      if (deduction.expiresOn <= today) {
        continue;
      }

      const [restored] = await tx.update(messageBalances).set({ units: sql`${messageBalances.units} + ${deduction.units}` })
        .where(and(eq(messageBalances.organizationId, organizationId), eq(messageBalances.channel, channel),
          eq(messageBalances.expiresOn, deduction.expiresOn)))
        .returning({ units: messageBalances.units });

      if (!restored) {
        throw new StateConflictError('Credit bucket no longer exists');
      }
    }
  }

  return { id: hold.id, channel, outcome: decision.to, amountMinor: decision.to === 'delivered' ? hold.amountMinor.toString() : '0' };
}
