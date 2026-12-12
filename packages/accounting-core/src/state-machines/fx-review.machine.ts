import type { StateMachineDef } from './machine.js';

type FxRequestStatus = 'pending' | 'posted' | 'rejected';
type FxReviewEvent = 'APPROVE' | 'REJECT';
type FxReviewContext = { independent: boolean; current: boolean; reason: boolean };

export const fxReviewMachine: StateMachineDef<FxRequestStatus, FxReviewEvent, FxReviewContext, 'POST_PAIR' | 'AUDIT'> = {
  name: 'PartyFxReview',
  initial: 'pending',
  states: ['pending', 'posted', 'rejected'],
  terminalStates: ['posted', 'rejected'],
  events: ['APPROVE', 'REJECT'],
  transitions: {
    pending: {
      APPROVE: {
        to: 'posted',
        guard: ctx => ctx.independent && ctx.current,
        effects: ['POST_PAIR', 'AUDIT'],
      },
      REJECT: {
        to: 'rejected',
        guard: ctx => ctx.independent && ctx.reason,
        effects: ['AUDIT'],
      },
    },
  },
};
