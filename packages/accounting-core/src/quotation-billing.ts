import { toMinor, type BillingPolicy, type BillingState, type BillingTerms } from '@tezaccount/shared';
import type { StateMachineDef } from './state-machines/machine.js';

type Event = 'approve' | 'reject' | 'withdraw' | 'apply' | 'authorize';

export const billingMachine: StateMachineDef<BillingState, Event, { independent: boolean }> = {
  name: 'QuotationBilling',
  states: ['pending', 'authorized', 'rejected', 'applied'],
  initial: 'pending',
  events: ['approve', 'reject', 'withdraw', 'apply', 'authorize'],
  terminalStates: ['rejected', 'applied'],
  transitions: {
    pending: {
      approve: { to: 'authorized', guard: context => context.independent || 'Requires a different approver' },
      reject: { to: 'rejected', guard: context => context.independent || 'Requires a different reviewer' },
      withdraw: { to: 'rejected' },
      authorize: { to: 'authorized' },
    },
    authorized: {
      apply: { to: 'applied' }, withdraw: { to: 'rejected' },
      reject: { to: 'rejected', guard: context => context.independent || 'Requires a different reviewer' },
    },
  },
};

function outcome(current: bigint, next: bigint, control: BillingPolicy['price']) {
  if (next < current || next < 0n) {
    return 'invalid';
  }

  if (next === current) {
    return 'same';
  }

  return (next - current) * 10000n <= current * BigInt(control.toleranceBps) ? 'within' : control.mode;
}

export function quotationExcess(policy: BillingPolicy, original: BillingTerms[], proposed: BillingTerms[]) {
  const byLine = new Map(proposed.map(line => [line.lineId, line]));

  if (!original.length || proposed.length !== original.length || byLine.size !== original.length) {
    return 'invalid';
  }

  const outcomes = original.flatMap(line => {
    const change = byLine.get(line.lineId);

    if (!change) {
      return ['invalid'];
    }

    return [
      outcome(toMinor(line.qty, 4), toMinor(change.qty, 4), policy.quantity),
      outcome(toMinor(line.unitPrice), toMinor(change.unitPrice), policy.price),
    ];
  });

  for (const decision of ['invalid', 'strict', 'approval', 'warning', 'within'] as const) {
    if (outcomes.includes(decision)) {
      return decision;
    }
  }

  return 'same';
}
