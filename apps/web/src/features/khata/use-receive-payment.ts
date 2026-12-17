import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { minorToDecimalString, toMinor, type SavedDocumentDraft } from '@tezaccount/shared';
import { useDocumentDraft } from '../drafts/use-document-draft';
import { apiErrorMessage } from '../../app/api-error-message';
import { useActiveBankAccounts } from '../accounting/accounts.queries';
import { useKhataOverview, useReceivePaymentMutation } from './khata.queries';
import { describeDivisionStatus } from './receive-payment-manual';
import {
  buildReceivePlan, describeFullBalance, invalidInvoicePicks, oldestFirst, openDivisionBalances, parseMinorOrZero,
  resolveReceiptRoute, resolveSplitMode, selectableBankAccounts, sumOpenMinor, toCoreSlices,
  type AutoSplitMode, type SplitMode,
} from './receive-payment-plan';
import { resolveDivisionAutoFill, resolveDivisionChoice } from './receive-payment-division';
import { buildReceiveRequest, isReceiveReady, type ReceiveFormValues, type ReceiveRequest } from './receive-payment-request';
import { createPostingSession } from './receive-payment-session';
import { useReceiveAllocation } from './use-receive-allocation';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY: ReceiveFormValues = {
  customerId: '', paymentDate: '', amount: '', wht: '', method: 'cash', bankCode: '', chequeNo: '', chequeBank: '',
  chequeDate: '', notes: '', splitMode: 'pro_rata', businessUnitId: '',
};

export function useReceivePayment(params: { partyId?: string; invoiceId?: string; onClose: () => void }) {
  const { t } = useTranslation(['ledger', 'common']);
  const [values, setValues] = useState<ReceiveFormValues>({ ...EMPTY, customerId: params.partyId ?? '' });
  const [amountAutoFilled, setAmountAutoFilled] = useState(false);
  const [keepAdvance, setKeepAdvance] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [splitChoice, setSplitChoice] = useState<SplitMode | undefined>();
  const [pending, setPending] = useState(false);
  const [session] = useState(() => createPostingSession<ReceiveRequest>());
  const drafts = useDocumentDraft();
  const safeId = UUID_RE.test(values.customerId) ? values.customerId : undefined;
  const khata = useKhataOverview(true, { limit: 1, slim: true, customerId: safeId });
  const bankQuery = useActiveBankAccounts();
  const mutation = useReceivePaymentMutation();
  const today = khata.data?.today ?? '';
  const activePaymentDate = values.paymentDate || today;
  const activeChequeDate = values.chequeDate || today;
  const route = resolveReceiptRoute(values.method, activeChequeDate, today);
  const customer = safeId ? khata.data?.customers.find((c) => c.id === safeId) : undefined;
  const openInvoices = useMemo(
    () =>
      oldestFirst(
        (customer?.invoices ?? []).filter(
          (inv) => inv.balanceDue > 0 && (route === 'pdc' || !activePaymentDate || inv.invoiceDate <= activePaymentDate)
        )
      ),
    [customer?.invoices, route, activePaymentDate]
  );
  const banks = selectableBankAccounts(bankQuery.data?.accounts ?? []);
  const splitMode = resolveSplitMode(khata.data?.org.trancheDefaultMode, splitChoice);
  const autoFallback: AutoSplitMode = khata.data?.org.trancheDefaultMode === 'priority_waterfall' ? 'priority_waterfall' : 'pro_rata';
  const divisionStatus = describeDivisionStatus({
    hasCustomer: Boolean(customer),
    orgUnits: khata.data?.businessUnits ?? [],
    openInvoices,
    openSlices: toCoreSlices,
  });
  const rawSplit: SplitMode = splitMode ?? values.splitMode;
  const effectiveSplit: SplitMode = rawSplit === 'manual' && divisionStatus.kind !== 'multi_unit' ? autoFallback : rawSplit;
  const allOpenUnits = useMemo(() => openDivisionBalances(openInvoices), [openInvoices]);
  const activeBusinessUnitId = effectiveSplit !== 'manual' && divisionStatus.kind === 'multi_unit' && allOpenUnits.some((u) => u.id === values.businessUnitId)
    ? values.businessUnitId
    : undefined;
  const totalMinor = parseMinorOrZero(values.amount) + parseMinorOrZero(values.wht);
  const onPrefillAmount = useCallback((amount: string) => setValues((v) => ({ ...v, amount })), []);
  const onClearAdvance = useCallback(() => setKeepAdvance(false), []);
  const alloc = useReceiveAllocation({
    invoiceId: params.invoiceId, openInvoices, totalMinor, effectiveSplit, autoFallback, activeBusinessUnitId,
    onPrefillAmount, onClearAdvance, onSplitChoice: setSplitChoice,
  });
  const linkedUnits = useMemo(() => (alloc.linkedInvoice ? openDivisionBalances([alloc.linkedInvoice]) : []), [alloc.linkedInvoice]);
  const openUnits = linkedUnits.length > 1 ? linkedUnits : allOpenUnits;
  const selectedUnit = openUnits.find((unit) => unit.id === activeBusinessUnitId);
  const full = describeFullBalance(sumOpenMinor(openInvoices), customer ? toMinor(customer.openReceivable.toFixed(2)) : 0n);
  const linkedOpenMinor = alloc.linkedInvoice ? sumOpenMinor([alloc.linkedInvoice], activeBusinessUnitId) : 0n;
  const stalePicks = invalidInvoicePicks(openInvoices, alloc.picks, activeBusinessUnitId);
  const plan = buildReceivePlan(
    openInvoices, totalMinor, effectiveSplit, alloc.hasPicks ? alloc.picks : undefined,
    alloc.manualSplits, alloc.manualTargetId ?? alloc.linkedInvoice?.id, activeBusinessUnitId
  );
  const pdcBlocked = route === 'pdc' && (alloc.hasPicks || parseMinorOrZero(values.wht) > 0n);
  const effective = { ...values, paymentDate: activePaymentDate, chequeDate: activeChequeDate, splitMode: effectiveSplit, businessUnitId: activeBusinessUnitId ?? '' };
  const dateValid = route === 'pdc' || (activePaymentDate !== '' && activePaymentDate <= today);
  const ready = isReceiveReady({ values: effective, plan, route, keepAdvance, hasPicks: alloc.hasPicks, splitKnown: splitMode !== undefined })
    && today !== '' && dateValid && !mutation.isPending && !drafts.open && !stalePicks && Boolean(customer) && !khata.isFetching;

  function patch(next: Partial<ReceiveFormValues>) {
    const nextValues = { ...values, ...next };
    const nextTotal = parseMinorOrZero(nextValues.amount) + parseMinorOrZero(nextValues.wht);

    if (next.amount !== undefined) {
      setAmountAutoFilled(false);
    }

    if (next.amount !== undefined || next.wht !== undefined) {
      alloc.syncOnAmountChange(nextTotal, effectiveSplit === 'manual', activeBusinessUnitId);
    }

    setValues(nextValues);
    setKeepAdvance(false);
  }

  function selectDivision(choice: string) {
    const { nextMode, nextUnitId } = resolveDivisionChoice(choice, autoFallback);
    const linkedUnitDueMinor = nextUnitId && alloc.linkedInvoice ? sumOpenMinor([alloc.linkedInvoice], nextUnitId) : 0n;
    const allUnitDueMinor = nextUnitId ? sumOpenMinor(openInvoices, nextUnitId) : 0n;
    const fill = resolveDivisionAutoFill({ nextUnitId, currentAmount: values.amount, wasAutoFilled: amountAutoFilled, linkedUnitDueMinor, allUnitDueMinor });
    const nextTotal = parseMinorOrZero(fill.amount) + parseMinorOrZero(values.wht);

    setSplitChoice(nextMode);
    setAmountAutoFilled(fill.autoFilled);
    setValues((v) => ({ ...v, splitMode: nextMode, businessUnitId: nextUnitId, amount: fill.amount }));
    setKeepAdvance(false);

    if (nextMode === 'manual') {
      alloc.applyManualSeed(nextTotal);
    } else {
      alloc.syncOnDivisionChange(nextUnitId || undefined, nextTotal);
    }
  }

  function selectCustomer(id: string) {
    alloc.resetPicks(true);
    setAmountAutoFilled(false);
    setValues((v) => ({ ...v, customerId: id, amount: '', businessUnitId: '' }));
  }

  function changePaymentDate(paymentDate: string) {
    alloc.resetPicks(effectiveSplit === 'manual');
    setAmountAutoFilled(false);
    setValues((v) => ({ ...v, paymentDate, businessUnitId: '' }));
  }

  function fillFullBalance() {
    alloc.resetPicks(effectiveSplit === 'manual');
    setAmountAutoFilled(false);
    const amountMinor = selectedUnit ? sumOpenMinor(openInvoices, selectedUnit.id) : full.amountMinor;

    setValues((v) => ({ ...v, amount: minorToDecimalString(amountMinor) }));
  }

  function restore(row: SavedDocumentDraft) {
    if (row.payload.kind !== 'receipt') {
      throw new Error('Receipt draft required');
    }

    alloc.restorePicks(row.payload.picks, row.payload.manualSplits, row.payload.manualInvoiceId);
    setAmountAutoFilled(false);
    setValues({ ...EMPTY, ...row.payload.values, businessUnitId: row.payload.values.businessUnitId ?? '' });
    setSplitChoice(row.payload.values.splitMode);
    setKeepAdvance(false);
    setMoreOpen(true);
  }

  async function handlePost() {
    if (!ready && !pending) {
      return;
    }

    try {
      const res = await session.run(
        buildReceiveRequest(effective, plan, today),
        (request, idempotencyKey) => mutation.mutateAsync({ request, idempotencyKey, draft: drafts.source })
      );

      if (res) {
        toast.success(t(res.route === 'pdc' ? 'receive.chequeSaved' : 'toast.tranchePosted', { voucherNo: res.reference, chequeNo: res.reference }));
        params.onClose();
      }
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setPending(session.hasPending());
    }
  }

  return {
    drafts, restore, stalePicks, clearPicks: () => alloc.resetPicks(effectiveSplit === 'manual'),
    values, effective, picks: alloc.picks, manualSplits: alloc.manualSplits, linkedInvoice: alloc.linkedInvoice, manualInvoice: alloc.manualInvoice,
    keepAdvance, setKeepAdvance, moreOpen, setMoreOpen, pending, khata, bankQuery, mutation, today,
    activePaymentDate, activeChequeDate, route, customer, openInvoices, banks, full, linkedOpenMinor, hasPicks: alloc.hasPicks,
    plan, pdcBlocked, ready, divisionStatus, openUnits, activeBusinessUnitId, selectedUnit, patch, selectDivision,
    selectCustomer, changePaymentDate, fillFullBalance, fillLinkedInvoice: () => alloc.fillLinkedInvoice(activeBusinessUnitId),
    handlePick: alloc.handlePick, setManualSplit: alloc.setManualSplit, selectManualInvoice: alloc.selectManualInvoice,
    handlePost, startOver: () => {
      session.reset();
      setPending(false);
    }, retryLoad: () => {
      void khata.refetch();
      void bankQuery.refetch();
    },
  };
}

export type ReceivePaymentState = ReturnType<typeof useReceivePayment>;
