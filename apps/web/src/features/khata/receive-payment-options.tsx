import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { minorToDecimalString, minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { DateText, useDateFormat } from '../../components/ui/date-text';
import { FIELD_CLASSES } from '../../components/ui/field-styles';
import { Input } from '../../components/ui/input';
import { ReceivePaymentDivisionSplit } from './receive-payment-division-split';
import { sumOpenMinor } from './receive-payment-plan';
import type { ReceivePaymentState } from './use-receive-payment';

const NOTE = 'rounded-lg border px-3 py-2 text-sm';

function ReceivePaymentBills({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const unitId = state.activeBusinessUnitId;
  const visible = state.openInvoices
    .map((inv) => ({ inv, openMinor: sumOpenMinor([inv], unitId) }))
    .filter(({ openMinor }) => openMinor > 0n);

  if (visible.length === 0) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-ui-fg-base">{t('receive.pickBills')}</p>
      <ul className="divide-y divide-ui-border-base rounded-lg bg-ui-bg-base shadow-borders-base">
        {visible.map(({ inv, openMinor }) => (
          <li key={inv.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="font-mono-num font-medium text-ui-fg-base">{inv.invoiceNumber}</span>
            <DateText value={inv.invoiceDate} className="text-ui-fg-muted" />
            <span className="font-mono-num ms-auto">{formatDisplayCurrency(minorToNumber(openMinor), currencyPrefix)}</span>
            <input
              inputMode="decimal"
              aria-label={t('receive.applyTo', { number: inv.invoiceNumber })}
              value={state.picks[inv.id] ?? ''}
              placeholder="0.00"
              onChange={(e) => state.handlePick(inv.id, e.target.value)}
              className={`font-mono-num h-7 w-28 px-2 text-end placeholder:text-ui-fg-muted ${FIELD_CLASSES}`}
            />
            <Button type="button" size="xs" variant="outline" onClick={() => state.handlePick(inv.id, minorToDecimalString(openMinor))}>
              {t('receive.billFull')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReceivePaymentMoreOptions({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { effective: values, patch } = state;

  return (
    <div className="space-y-4">
      {state.route === 'pdc' && !state.pdcBlocked ? (
        <p className="text-sm text-ui-fg-subtle">{t('receive.chequeOldest')}</p>
      ) : (
        <>
          {values.splitMode !== 'manual' && <ReceivePaymentBills state={state} />}
          <Input label={t('receive.wht')} inputMode="decimal" isMono value={values.wht} onChange={(e) => patch({ wht: e.target.value })} />
        </>
      )}

      <Input label={t('receive.notes')} value={values.notes} maxLength={500} onChange={(e) => patch({ notes: e.target.value })} />
    </div>
  );
}

function ReceivePaymentSummary({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const dateFormat = useDateFormat();
  const { plan, linkedInvoice, selectedUnit } = state;
  const money = (minor: bigint) => formatDisplayCurrency(minorToNumber(minor), currencyPrefix);
  const divisionLine = plan.divisions.map((d) => `${d.name} ${formatDisplayCurrency(minorToNumber(d.minor), '')}`).join(' · ');

  if (state.route === 'pdc') {
    return (
      <p className={`${NOTE} border-ui-tag-blue-border bg-ui-tag-blue-bg text-ui-tag-blue-text`}>
        {t('receive.chequeLater', { date: formatDisplayDate(state.activeChequeDate, dateFormat) })}
      </p>
    );
  }

  let summaryText = selectedUnit
    ? t('receive.oldestFirstUnit', { division: selectedUnit.name })
    : t('receive.oldestFirst');

  if (state.effective.splitMode === 'manual' && state.manualInvoice) {
    summaryText = t('receive.manualBillSummary', { number: state.manualInvoice.invoiceNumber });
  } else if (linkedInvoice) {
    summaryText = selectedUnit
      ? t('receive.linkedInvoiceUnit', { number: linkedInvoice.invoiceNumber, division: selectedUnit.name })
      : t('receive.linkedInvoice', { number: linkedInvoice.invoiceNumber });
  } else if (state.hasPicks) {
    summaryText = selectedUnit
      ? t('receive.pickedBillsUnit', { division: selectedUnit.name })
      : t('receive.pickedBills');
  }

  const showDivisionLine = plan.divisions.length > 1 || (Boolean(selectedUnit) && plan.divisions.length === 1);

  return (
    <div className="space-y-2">
      <p className="text-sm text-ui-fg-subtle">{summaryText}</p>

      {showDivisionLine && (
        <p className="font-mono-num text-sm font-medium text-ui-fg-base">{divisionLine}</p>
      )}

      {plan.picksExceedAmount && (
        <p role="alert" className={`${NOTE} border-ui-tag-red-border bg-ui-tag-red-bg text-ui-tag-red-text`}>
          {t('receive.overPicked')}
        </p>
      )}

      {plan.surplusMinor > 0n && (
        <label className={`${NOTE} flex items-start gap-2 border-ui-tag-orange-border bg-ui-tag-orange-bg text-ui-tag-orange-text`}>
          <input type="checkbox" className="mt-0.5" checked={state.keepAdvance} onChange={(e) => state.setKeepAdvance(e.target.checked)} />
          <span>
            {plan.allocations.length === 0
              ? t('receive.advanceAll', { amount: money(plan.surplusMinor) })
              : t('receive.keepAdvance', { amount: money(plan.surplusMinor) })}
          </span>
        </label>
      )}
    </div>
  );
}

export function ReceivePaymentAllocation({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation(['ledger', 'sales']);

  return (
    <div className="space-y-3 rounded-lg bg-ui-bg-subtle p-4 shadow-borders-base">
      <ReceivePaymentSummary state={state} />
      <ReceivePaymentDivisionSplit state={state} />

      {(state.hasPicks || state.stalePicks || Boolean(state.linkedInvoice)) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {state.stalePicks && !state.khata.isFetching && <span role="alert">{t('sales:drafts.stalePicks')}</span>}
          <Button size="xs" onClick={state.clearPicks}>{t('sales:drafts.clearPicks')}</Button>
        </div>
      )}

      {state.pdcBlocked && (
        <p role="alert" className={`${NOTE} border-ui-tag-red-border bg-ui-tag-red-bg text-ui-tag-red-text`}>
          {t('receive.chequeRemoveExtras')}
        </p>
      )}

      <Button
        type="button" size="xs" variant="ghost" className="-ms-2" aria-expanded={state.moreOpen}
        onClick={() => state.setMoreOpen((open) => !open)}
      >
        <ChevronDown className={state.moreOpen ? 'size-3.5 rotate-180' : 'size-3.5'} />
        {state.moreOpen ? t('receive.fewerOptions') : t('receive.moreOptions')}
      </Button>

      {state.moreOpen && <ReceivePaymentMoreOptions state={state} />}
    </div>
  );
}
