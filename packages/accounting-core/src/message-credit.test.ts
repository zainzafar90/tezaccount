import { describe, expect, it } from 'vitest';
import {
  checkStatechart, getAllowedEvents, InvalidTransitionError, messageCreditMachine, toMermaidStatechart, transition,
} from './state-machines/index.js';

describe('Message credit evidence', () => {
  it('makes each confirmation terminal and releases credits only on confirmed failure', () => {
    const machine = messageCreditMachine;

    expect(checkStatechart(machine).ok).toBe(true);
    expect(toMermaidStatechart(machine)).toContain('CONFIRM_FAILURE');

    for (const state of machine.states) {
      expect(getAllowedEvents(machine, state, undefined)).toEqual(state === 'held' ? machine.events : []);

      for (const event of machine.events) {
        const apply = () => transition(machine, state, event, undefined);

        if (state !== 'held') {
          expect(apply).toThrow(InvalidTransitionError);
        } else {
          expect(apply().effects).toEqual(event === 'CONFIRM_FAILURE' ? ['RESTORE_CREDITS'] : []);
          expect(apply().to).toBe(event === 'CONFIRM_FAILURE' ? 'failed' : 'delivered');
        }
      }
    }
  });
});
