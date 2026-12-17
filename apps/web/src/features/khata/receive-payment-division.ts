import { minorToDecimalString } from '@tezaccount/shared';
import type { AutoSplitMode, SplitMode } from './receive-payment-plan';

export function resolveDivisionChoice(choice: string, autoFallback: AutoSplitMode): { nextMode: SplitMode; nextUnitId: string } {
  if (choice === 'manual') {
    return { nextMode: 'manual', nextUnitId: '' };
  }

  if (choice.startsWith('unit:')) {
    return { nextMode: autoFallback, nextUnitId: choice.slice(5) };
  }

  return {
    nextMode: choice === 'priority_waterfall' ? 'priority_waterfall' : 'pro_rata',
    nextUnitId: '',
  };
}

export function resolveDivisionAutoFill(params: {
  nextUnitId: string;
  currentAmount: string;
  wasAutoFilled: boolean;
  linkedUnitDueMinor: bigint;
  allUnitDueMinor: bigint;
}): { amount: string; autoFilled: boolean } {
  const canReplace = params.currentAmount.trim() === '' || params.wasAutoFilled;

  if (!canReplace) {
    return { amount: params.currentAmount, autoFilled: false };
  }

  if (!params.nextUnitId) {
    return { amount: params.wasAutoFilled ? '' : params.currentAmount, autoFilled: false };
  }

  const targetMinor = params.linkedUnitDueMinor > 0n ? params.linkedUnitDueMinor : params.allUnitDueMinor;

  if (targetMinor <= 0n) {
    return { amount: '', autoFilled: false };
  }

  return { amount: minorToDecimalString(targetMinor), autoFilled: true };
}
