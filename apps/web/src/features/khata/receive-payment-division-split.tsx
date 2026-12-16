import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { FIELD_CLASSES } from '../../components/ui/field-styles';
import { Select } from '../../components/ui/select';
import { toCoreSlices } from './receive-payment-plan';
import type { ReceivePaymentState } from './use-receive-payment';

const ALERT_CLS = 'rounded-lg border border-ui-tag-red-border bg-ui-tag-red-bg px-3 py-2 text-xs text-ui-tag-red-text';

function ManualDivisionInputs({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const statusId = useId();
  const { manualInvoice, openInvoices, plan } = state;
  const money = (minor: bigint) => formatDisplayCurrency(minorToNumber(minor), currencyPrefix);
  const slices = manualInvoice ? toCoreSlices(manualInvoice) : [];
  const invalidIds = new Set(plan.manualEval?.invalidUnitIds ?? []);
  const remaining = plan.manualEval?.remainingToAssignMinor ?? 0n;
  const hasMessage = plan.manualError === 'invalid_input' || plan.manualError === 'sum_mismatch';

  return (
    <div className="space-y-2.5 rounded-lg bg-ui-bg-base p-3 shadow-borders-base">
      {openInvoices.length > 1 && (
        <Select
          compact
          label={t('receive.manualInvoice')}
          value={manualInvoice?.id ?? ''}
          placeholder={t('receive.manualInvoicePick')}
          options={openInvoices.map((inv) => ({
            value: inv.id,
            label: `${inv.invoiceNumber} · ${formatDisplayCurrency(inv.balanceDue, currencyPrefix)}`,
          }))}
          onChange={state.selectManualInvoice}
        />
      )}

      {plan.manualError === 'requires_single_bill' && (
        <p role="alert" className={ALERT_CLS}>{t('receive.manualSingleBill')}</p>
      )}

      {manualInvoice && slices.length > 0 && (
        <>
          <ul className="divide-y divide-ui-border-base">
            {slices.map((slice) => {
              const name = slice.businessUnitName ?? slice.businessUnitId;
              const isInvalid = invalidIds.has(slice.businessUnitId);

              return (
                <li key={slice.businessUnitId} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ui-fg-base">{name}</p>
                    <p className="font-mono-num text-xs text-ui-fg-muted">
                      {t('receive.divisionDue', { amount: money(slice.remainingAmountMinor) })}
                    </p>
                  </div>
                  <input
                    inputMode="decimal"
                    aria-label={t('receive.manualUnitAmount', { division: name })}
                    aria-invalid={isInvalid}
                    aria-describedby={hasMessage ? statusId : undefined}
                    value={state.manualSplits[slice.businessUnitId] ?? ''}
                    placeholder="0.00"
                    onChange={(e) => state.setManualSplit(slice.businessUnitId, e.target.value)}
                    className={`font-mono-num h-8 w-32 px-2 text-end placeholder:text-ui-fg-muted ${FIELD_CLASSES}${isInvalid ? ' shadow-borders-error' : ''}`}
                  />
                </li>
              );
            })}
          </ul>

          {plan.manualError === 'invalid_input' && (
            <p id={statusId} aria-live="polite" className={ALERT_CLS}>{t('receive.manualInvalid')}</p>
          )}

          {plan.manualError === 'sum_mismatch' && (
            <p id={statusId} aria-live="polite" className={ALERT_CLS}>
              {remaining > 0n
                ? t('receive.manualRemaining', { amount: money(remaining) })
                : t('receive.manualOver', { amount: money(-remaining) })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function ReceivePaymentDivisionSplit({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const { divisionStatus, effective: values, route, openUnits, activeBusinessUnitId } = state;

  if (route === 'pdc' || divisionStatus.kind === 'none') {
    return null;
  }

  if (divisionStatus.kind === 'single_org_unit') {
    return (
      <p className="text-xs text-ui-fg-muted">
        {t('receive.singleOrgDivisionNote', { division: divisionStatus.divisionName })}
      </p>
    );
  }

  if (divisionStatus.kind === 'single_bill_unit') {
    return (
      <p className="text-xs text-ui-fg-muted">
        {t('receive.singleBillDivisionNote', { division: divisionStatus.divisionName })}
      </p>
    );
  }

  let selectedValue: string = values.splitMode;

  if (values.splitMode !== 'manual' && activeBusinessUnitId) {
    selectedValue = `unit:${activeBusinessUnitId}`;
  }

  return (
    <div className="space-y-3">
      <Select
        label={t('receive.division')}
        value={selectedValue}
        options={[
          { value: 'pro_rata', label: t('receive.divisionProportional') },
          { value: 'priority_waterfall', label: t('receive.divisionPriority') },
          ...openUnits.map((unit) => ({
            value: `unit:${unit.id}`,
            label: t('receive.divisionOnlyOption', {
              division: unit.name,
              amount: formatDisplayCurrency(minorToNumber(unit.remainingMinor), currencyPrefix),
            }),
          })),
          { value: 'manual', label: t('receive.splitManual') },
        ]}
        onChange={state.selectDivision}
      />

      {values.splitMode === 'manual' && <ManualDivisionInputs state={state} />}
    </div>
  );
}
