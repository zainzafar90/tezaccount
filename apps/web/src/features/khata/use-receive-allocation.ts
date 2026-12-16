import { useEffect, useRef, useState } from 'react';
import { minorToDecimalString } from '@tezaccount/shared';
import type { InvoiceView } from './khata.types';
import { pickDefaultManualInvoice, resolveManualInvoice, seedManualSplits } from './receive-payment-manual';
import { parseMinorOrZero, sumOpenMinor, toCoreSlices, type AutoSplitMode, type SplitMode } from './receive-payment-plan';

export interface ReceiveAllocationParams {
  invoiceId?: string;
  openInvoices: InvoiceView[];
  totalMinor: bigint;
  effectiveSplit: SplitMode;
  autoFallback: AutoSplitMode;
  activeBusinessUnitId?: string;
  onPrefillAmount: (amount: string) => void;
  onClearAdvance: () => void;
  onSplitChoice: (mode: SplitMode | undefined) => void;
}

export function useReceiveAllocation(params: ReceiveAllocationParams) {
  const { openInvoices, totalMinor, effectiveSplit, autoFallback, activeBusinessUnitId, onPrefillAmount, onClearAdvance, onSplitChoice } = params;
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [manualSplits, setManualSplits] = useState<Record<string, string>>({});
  const [manualTargetId, setManualTargetId] = useState<string | null>(null);
  const [linkedInvoiceId, setLinkedInvoiceId] = useState<string | null>(params.invoiceId ?? null);
  const manualDirtyRef = useRef(false);
  const lastAutoModeRef = useRef<AutoSplitMode>(autoFallback);
  const hasPicks = Object.values(picks).some((v) => parseMinorOrZero(v) > 0n);
  const linkedInvoice = linkedInvoiceId ? openInvoices.find((inv) => inv.id === linkedInvoiceId) : undefined;
  const manualInvoice = resolveManualInvoice(openInvoices, hasPicks ? picks : undefined, parseMinorOrZero, manualTargetId ?? linkedInvoice?.id);

  useEffect(() => {
    if (effectiveSplit !== 'manual') {
      lastAutoModeRef.current = effectiveSplit;
    }
  }, [effectiveSplit]);

  function selectManualInvoice(invoiceId: string) {
    const target = openInvoices.find((inv) => inv.id === invoiceId);

    if (!target) {
      return;
    }

    const openMinor = sumOpenMinor([target]);
    const seedAmount = totalMinor > 0n && totalMinor < openMinor ? totalMinor : openMinor;

    setLinkedInvoiceId(null);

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

  function syncOnAmountChange(nextTotal: bigint, isManual: boolean, unitId = activeBusinessUnitId) {
    if (linkedInvoice) {
      const openMinor = sumOpenMinor([linkedInvoice], unitId);
      const capped = nextTotal < openMinor ? nextTotal : openMinor;

      setPicks(capped > 0n ? { [linkedInvoice.id]: minorToDecimalString(capped) } : {});
    }

    if (isManual && !manualDirtyRef.current && manualInvoice) {
      setManualSplits(seedManualSplits(toCoreSlices(manualInvoice), nextTotal, lastAutoModeRef.current));
    }
  }

  function syncOnDivisionChange(nextUnitId: string | undefined, currentTotal: bigint) {
    if (linkedInvoice) {
      const openMinor = sumOpenMinor([linkedInvoice], nextUnitId);

      if (openMinor <= 0n) {
        setLinkedInvoiceId(null);
        setPicks({});

        return;
      }

      const capped = currentTotal < openMinor ? currentTotal : openMinor;

      setPicks(capped > 0n ? { [linkedInvoice.id]: minorToDecimalString(capped) } : {});

      return;
    }

    if (!hasPicks) {
      return;
    }

    const nextPicks: Record<string, string> = {};

    for (const inv of openInvoices) {
      const picked = parseMinorOrZero(picks[inv.id] ?? '');
      const openMinor = sumOpenMinor([inv], nextUnitId);

      if (picked > 0n && openMinor > 0n) {
        nextPicks[inv.id] = minorToDecimalString(picked < openMinor ? picked : openMinor);
      }
    }

    setPicks(nextPicks);
  }

  function fillLinkedInvoice(unitId = activeBusinessUnitId) {
    if (!linkedInvoice) {
      return;
    }

    const openMinor = sumOpenMinor([linkedInvoice], unitId);

    if (openMinor <= 0n) {
      return;
    }

    const dueStr = minorToDecimalString(openMinor);

    setPicks({ [linkedInvoice.id]: dueStr });

    if (effectiveSplit === 'manual' && !manualDirtyRef.current) {
      setManualSplits(seedManualSplits(toCoreSlices(linkedInvoice), openMinor, lastAutoModeRef.current));
    }

    onPrefillAmount(dueStr);
    onClearAdvance();
  }

  function handlePick(id: string, value: string) {
    setLinkedInvoiceId(null);
    setPicks((p) => ({ ...p, [id]: value }));
    onClearAdvance();
  }

  function setManualSplit(unitId: string, value: string) {
    manualDirtyRef.current = true;
    setManualSplits((prev) => ({ ...prev, [unitId]: value }));
    onClearAdvance();
  }

  function resetPicks(clearSplit = false) {
    setLinkedInvoiceId(null);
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
    setLinkedInvoiceId(null);
    manualDirtyRef.current = Boolean(nextManual && Object.keys(nextManual).length > 0);
    setPicks(nextPicks);
    setManualSplits(nextManual ?? {});
    setManualTargetId(nextManualId || null);
  }

  return {
    picks, manualSplits, manualTargetId, hasPicks, linkedInvoice, manualInvoice,
    selectManualInvoice, applyManualSeed, syncOnAmountChange, syncOnDivisionChange,
    fillLinkedInvoice, handlePick, setManualSplit, resetPicks, restorePicks,
  };
}
