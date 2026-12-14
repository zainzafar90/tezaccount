import { useEffect, useRef, useState } from 'react';
import { minorToDecimalString } from '@tezaccount/shared';
import type { InvoiceView } from './khata.types';
import { pickDefaultManualInvoice, resolveManualInvoice, seedManualSplits } from './receive-payment-manual';
import { parseMinorOrZero, sumOpenMinor, toCoreSlices, type AutoSplitMode, type SplitMode } from './receive-payment-plan';

export interface ReceiveAllocationParams {
  invoiceId?: string;
  openInvoices: InvoiceView[];
  isFetching: boolean;
  totalMinor: bigint;
  effectiveSplit: SplitMode;
  autoFallback: AutoSplitMode;
  onPrefillAmount: (amount: string) => void;
  onClearAdvance: () => void;
  onSplitChoice: (mode: SplitMode | undefined) => void;
}

export function useReceiveAllocation(params: ReceiveAllocationParams) {
  const { openInvoices, isFetching, totalMinor, effectiveSplit, autoFallback, onPrefillAmount, onClearAdvance, onSplitChoice } = params;
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [manualSplits, setManualSplits] = useState<Record<string, string>>({});
  const [manualTargetId, setManualTargetId] = useState<string | null>(null);
  const prefilled = useRef(false);
  const userTypedAmountRef = useRef(false);
  const linkedInvoiceIdRef = useRef<string | null>(null);
  const manualDirtyRef = useRef(false);
  const lastAutoModeRef = useRef<AutoSplitMode>(autoFallback);
  const hasPicks = Object.values(picks).some((v) => parseMinorOrZero(v) > 0n);
  const manualInvoice = resolveManualInvoice(openInvoices, hasPicks ? picks : undefined, parseMinorOrZero, manualTargetId);

  useEffect(() => {
    if (effectiveSplit !== 'manual') {
      lastAutoModeRef.current = effectiveSplit;
    }
  }, [effectiveSplit]);

  useEffect(() => {
    const match = openInvoices.find((inv) => inv.id === params.invoiceId);

    if (!params.invoiceId || prefilled.current || isFetching || !match) {
      return;
    }

    prefilled.current = true;
    linkedInvoiceIdRef.current = match.id;

    if (userTypedAmountRef.current) {
      const openMinor = sumOpenMinor([match]);
      const capped = totalMinor < openMinor ? totalMinor : openMinor;

      setPicks(capped > 0n ? { [match.id]: minorToDecimalString(capped) } : {});

      return;
    }

    const dueStr = match.balanceDue.toFixed(2);

    onPrefillAmount(dueStr);
    setPicks({ [match.id]: dueStr });
  }, [params.invoiceId, openInvoices, isFetching, totalMinor, onPrefillAmount]);

  function selectManualInvoice(invoiceId: string) {
    const target = openInvoices.find((inv) => inv.id === invoiceId);

    if (!target) {
      return;
    }

    const openMinor = sumOpenMinor([target]);
    const seedAmount = totalMinor > 0n && totalMinor < openMinor ? totalMinor : openMinor;

    prefilled.current = true;
    linkedInvoiceIdRef.current = null;

    if (hasPicks) {
      setPicks({});
    }

    manualDirtyRef.current = false;
    setManualTargetId(target.id);
    setManualSplits(seedManualSplits(toCoreSlices(target), seedAmount, lastAutoModeRef.current));

    if (totalMinor <= 0n) {
      onPrefillAmount(minorToDecimalString(openMinor));
    }

    onClearAdvance();
  }

  function applyManualSeed(nextTotal: bigint) {
    const target = manualInvoice ?? (hasPicks ? undefined : pickDefaultManualInvoice(openInvoices, toCoreSlices));

    if (!target) {
      return;
    }

    if (!manualInvoice) {
      setManualTargetId(target.id);
    }

    manualDirtyRef.current = false;
    setManualSplits(seedManualSplits(toCoreSlices(target), nextTotal, lastAutoModeRef.current));
  }

  function syncOnAmountChange(nextTotal: bigint, isManual: boolean) {
    userTypedAmountRef.current = true;
    const linked = linkedInvoiceIdRef.current ? openInvoices.find((inv) => inv.id === linkedInvoiceIdRef.current) : undefined;

    if (linked) {
      const openMinor = sumOpenMinor([linked]);
      const capped = nextTotal < openMinor ? nextTotal : openMinor;

      setPicks(capped > 0n ? { [linked.id]: minorToDecimalString(capped) } : {});
    }

    if (isManual && !manualDirtyRef.current && manualInvoice) {
      setManualSplits(seedManualSplits(toCoreSlices(manualInvoice), nextTotal, lastAutoModeRef.current));
    }
  }

  function handlePick(id: string, value: string) {
    linkedInvoiceIdRef.current = null;
    setPicks((p) => ({ ...p, [id]: value }));
    onClearAdvance();
  }

  function setManualSplit(unitId: string, value: string) {
    manualDirtyRef.current = true;
    setManualSplits((prev) => ({ ...prev, [unitId]: value }));
    onClearAdvance();
  }

  function resetPicks(clearSplit = false) {
    linkedInvoiceIdRef.current = null;
    manualDirtyRef.current = false;
    setPicks({});
    setManualSplits({});
    setManualTargetId(null);

    if (clearSplit) {
      onSplitChoice(undefined);
    }

    onClearAdvance();
  }

  function restorePicks(nextPicks: Record<string, string>, nextManual?: Record<string, string>, nextManualId?: string) {
    prefilled.current = true;
    linkedInvoiceIdRef.current = null;
    manualDirtyRef.current = Boolean(nextManual && Object.keys(nextManual).length > 0);
    setPicks(nextPicks);
    setManualSplits(nextManual ?? {});
    setManualTargetId(nextManualId || null);
  }

  return {
    picks, manualSplits, manualTargetId, hasPicks, manualInvoice,
    selectManualInvoice, applyManualSeed, syncOnAmountChange, handlePick, setManualSplit, resetPicks, restorePicks,
  };
}
