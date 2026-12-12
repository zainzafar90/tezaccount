import type { StateMachineDef } from './machine.js';

export type MessageCreditStatus = 'held' | 'delivered' | 'failed';
export type MessageCreditEvent = 'CONFIRM_DELIVERY' | 'CONFIRM_FAILURE';

export const messageCreditMachine: StateMachineDef<MessageCreditStatus, MessageCreditEvent, undefined, 'RESTORE_CREDITS'> = {
  name: 'MessageCredit',
  initial: 'held',
  states: ['held', 'delivered', 'failed'],
  events: ['CONFIRM_DELIVERY', 'CONFIRM_FAILURE'],
  terminalStates: ['delivered', 'failed'],
  transitions: {
    held: {
      CONFIRM_DELIVERY: { to: 'delivered' },
      CONFIRM_FAILURE: { to: 'failed', effects: ['RESTORE_CREDITS'] },
    },
  },
};
