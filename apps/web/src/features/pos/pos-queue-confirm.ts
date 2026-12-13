import { minorStringToBigInt, minorToDecimalString, posCheckoutSchema, toMinor } from '@tezaccount/shared';
import type { TFunction } from 'i18next';
import { toast } from 'sonner';
import { isPosQuoteOutOfRange } from './pos-checkout-payload';
import type { PendingPosCashAdjustment, QueuedPosOrder } from './pos-offline-queue';
import { repriceQueuedOrder } from './pos-queue-review';

export async function confirmAndRepriceQueuedOrder(
  item: QueuedPosOrder,
  t: TFunction<'pos'>,
  isStillPending?: () => boolean,
  persistOrder?: (order: QueuedPosOrder) => boolean
): Promise<QueuedPosOrder | null> {
  const persist = persistOrder ?? (() => true);
  let workingItem = item;

  if (item.pendingAdjustment) {
    const adj = item.pendingAdjustment;
    const completed = window.confirm(t('attention.recoverAdjustment', {
      action: adj.kind === 'collect' ? t('attention.adjustmentCollect') : t('attention.adjustmentRefund'),
      amount: adj.amountMajor,
      method: adj.paymentMode,
    }));

    if (isStillPending && !isStillPending()) {
      return null;
    }

    const recoveredMinor = completed ? adj.targetCollectedMinor : adj.priorCollectedMinor;
    const recovered: QueuedPosOrder = {
      ...item,
      originalCollectedMinor: recoveredMinor,
      pendingAdjustment: undefined,
      payload: { ...item.payload, tenderedMajor: minorToDecimalString(minorStringToBigInt(recoveredMinor)) },
    };

    if (!persist(recovered)) {
      return null;
    }

    workingItem = recovered;
  }

  const { revised, changes, tenderShortfall, tenderRefund, zeroTotalBlocked } = await repriceQueuedOrder(workingItem);

  if (isStillPending && !isStillPending()) {
    return null;
  }

  if (zeroTotalBlocked) {
    toast.error(t('attention.zeroTotalBlocked'));

    return null;
  }

  if (tenderShortfall && tenderShortfall.paymentMode !== 'cash') {
    toast.error(t('attention.nonCashShortfall', {
      method: tenderShortfall.paymentMode,
      current: tenderShortfall.currentMajor,
      required: tenderShortfall.requiredMajor,
    }));

    return null;
  }

  const candidateTender = tenderShortfall?.requiredMajor ?? tenderRefund?.requiredMajor ?? revised.payload.tenderedMajor;
  const candidatePayload = { ...revised.payload, tenderedMajor: candidateTender };

  if (
    isPosQuoteOutOfRange(candidatePayload.acceptedQuote, candidatePayload.tenderedMajor, candidatePayload.lines)
    || !posCheckoutSchema.safeParse(candidatePayload).success
  ) {
    toast.error(t('cart.invalidAmountHint'));

    return null;
  }

  const approved = window.confirm(t('attention.confirmPrices', { before: workingItem.summaryTotal, after: revised.summaryTotal, changes }));

  if (!approved || (isStillPending && !isStillPending())) {
    return null;
  }

  const priorMinor = workingItem.originalCollectedMinor ?? revised.originalCollectedMinor ?? '0';

  if (tenderShortfall || tenderRefund) {
    const requiredMajor = tenderShortfall ? tenderShortfall.requiredMajor : (tenderRefund?.requiredMajor ?? '0.00');
    const targetMinor = toMinor(requiredMajor).toString();
    const pendingAdj: PendingPosCashAdjustment = tenderShortfall
      ? {
        kind: 'collect',
        paymentMode: tenderShortfall.paymentMode,
        amountMajor: minorToDecimalString(toMinor(tenderShortfall.requiredMajor) - toMinor(tenderShortfall.currentMajor)),
        priorCollectedMinor: priorMinor,
        targetCollectedMinor: targetMinor,
      }
      : {
        kind: 'refund',
        paymentMode: tenderRefund?.paymentMode ?? revised.payload.paymentMode,
        amountMajor: tenderRefund?.refundMajor ?? '0.00',
        priorCollectedMinor: priorMinor,
        targetCollectedMinor: targetMinor,
      };

    /* Persist write-ahead intent before requesting physical cash change */
    if (!persist({ ...workingItem, pendingAdjustment: pendingAdj })) {
      return null;
    }

    const cashOk = tenderShortfall
      ? window.confirm(t('attention.confirmCashTender', { current: tenderShortfall.currentMajor, required: tenderShortfall.requiredMajor }))
      : window.confirm(t('attention.confirmRefund', {
        method: tenderRefund?.paymentMode ?? revised.payload.paymentMode,
        collected: tenderRefund?.collectedMajor ?? '0.00',
        required: requiredMajor,
        refund: tenderRefund?.refundMajor ?? '0.00',
      }));

    if (!cashOk || (isStillPending && !isStillPending())) {
      persist({ ...workingItem, pendingAdjustment: undefined });

      return null;
    }

    revised.payload = { ...revised.payload, tenderedMajor: requiredMajor };
    revised.originalCollectedMinor = targetMinor;
    revised.pendingAdjustment = undefined;
  }

  if (!persist(revised)) {
    return null;
  }

  return revised;
}
