import type { KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Button } from '../../components/ui/button';
import { QueryErrorState } from '../../components/ui/query-error-state';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { DocumentDraftPanel } from '../drafts/document-draft-panel';
import { classifyReceiveKey, focusNextField } from './receive-payment-keys';
import { ReceivePaymentAmount } from './receive-payment-amount';
import { ReceivePaymentMethod } from './receive-payment-method';
import { ReceivePaymentMoreOptions } from './receive-payment-more-options';
import { ReceivePaymentSummary } from './receive-payment-summary';
import { useReceivePayment } from './use-receive-payment';

export interface ReceivePaymentFormProps {
  partyId?: string;
  invoiceId?: string;
  onClose: () => void;
}

function ReceivePaymentRetryNotice({ onStartOver }: { onStartOver: () => void }) {
  const { t } = useTranslation('ledger');

  return (
    <div role="alert" className="space-y-2 rounded-lg border border-ui-tag-orange-border bg-ui-tag-orange-bg px-3 py-2 text-sm text-ui-tag-orange-text">
      <p>{t('receive.retryNotice')}</p>
      <Button type="button" size="xs" variant="outline" onClick={onStartOver}>{t('receive.startOver')}</Button>
    </div>
  );
}

const toPartyOption = (c: SearchPartyHit) => ({
  value: c.id,
  label: c.businessName,
  description: c.accountNumber,
  keywords: `${c.accountNumber} ${c.phone}`,
});

export function ReceivePaymentForm({ partyId, invoiceId, onClose }: ReceivePaymentFormProps) {
  const { t } = useTranslation(['ledger', 'common', 'sales']);
  const { currencyPrefix } = useLocale();
  const state = useReceivePayment({ partyId, invoiceId, onClose });

  function handleKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    const action = classifyReceiveKey({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      defaultPrevented: e.defaultPrevented,
      targetTag: (e.target as HTMLElement).tagName,
    });

    if (action === 'ignore') {
      return;
    }

    e.preventDefault();

    if (action === 'post') {
      void state.handlePost();

      return;
    }

    focusNextField(e.currentTarget, e.target as Element);
  }

  if (state.khata.isError || state.bankQuery.isError) {
    return (
      <QueryErrorState
        title={t('receive.loadFailed')}
        error={state.khata.error ?? state.bankQuery.error}
        onRetry={state.retryLoad}
      />
    );
  }

  return (
    <form onSubmit={(e) => e.preventDefault()} onKeyDown={handleKeyDown} className="space-y-4">
      <DocumentDraftPanel
        state={state.drafts} payload={{ kind: 'receipt', values: state.effective, picks: state.picks }}
        disabled={state.pending || state.mutation.isPending || !state.today} onRestore={state.restore}
      />
      <fieldset disabled={state.pending || state.mutation.isPending} className="min-w-0 space-y-5 border-0 p-0">
        <div className="space-y-1.5">
          <AsyncEntityCombobox<SearchPartyHit>
            label={t('common:fields.customer')}
            entityType="customers"
            value={state.values.customerId}
            fallbackOption={
              state.customer
                ? { value: state.customer.id, label: state.customer.businessName, description: state.customer.accountNumber }
                : undefined
            }
            placeholder={t('receive.customerPlaceholder')}
            mapOption={toPartyOption}
            onSelect={state.selectCustomer}
          />

          {state.customer && (
            <p className="font-mono-num text-sm text-ui-fg-subtle">
              {t('receive.balance', { amount: formatDisplayCurrency(state.customer.openReceivable, currencyPrefix) })}
            </p>
          )}
        </div>

        <ReceivePaymentAmount
          amount={state.values.amount}
          paymentDate={state.activePaymentDate}
          maxDate={state.today}
          showPaymentDate={state.route !== 'pdc'}
          fullMinor={state.full.amountMinor}
          creditMinor={state.full.creditMinor}
          onAmount={(amount) => state.patch({ amount })}
          onPaymentDate={state.changePaymentDate}
          onFull={state.fillFullBalance}
        />

        <ReceivePaymentMethod
          values={state.values}
          chequeDate={state.activeChequeDate}
          banks={state.banks}
          onPatch={state.patch}
        />

        <div className="space-y-3 rounded-lg bg-ui-bg-subtle p-4 shadow-borders-base">
          <ReceivePaymentSummary
            plan={state.plan}
            isPdc={state.route === 'pdc'}
            chequeDate={state.activeChequeDate}
            hasPicks={state.hasPicks}
            keepAdvance={state.keepAdvance}
            onKeepAdvance={state.setKeepAdvance}
          />

          {(state.hasPicks || state.stalePicks) && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {state.stalePicks && !state.khata.isFetching && <span role="alert">{t('sales:drafts.stalePicks')}</span>}
              <Button size="xs" onClick={state.clearPicks}>{t('sales:drafts.clearPicks')}</Button>
            </div>
          )}

          {state.pdcBlocked && (
            <p role="alert" className="rounded-lg border border-ui-tag-red-border bg-ui-tag-red-bg px-3 py-2 text-sm text-ui-tag-red-text">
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

          {state.moreOpen && (
            <ReceivePaymentMoreOptions
              values={state.effective}
              isPdc={state.route === 'pdc' && !state.pdcBlocked}
              openInvoices={state.openInvoices}
              picks={state.picks}
              showSplit={state.unitCount > 1}
              onPatch={state.patch}
              onPick={state.handlePick}
            />
          )}
        </div>
      </fieldset>

      {state.pending && <ReceivePaymentRetryNotice onStartOver={state.startOver} />}

      <div className="flex flex-col-reverse gap-2 border-t border-ui-border-base pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
        <Button type="button" variant="primary" disabled={!state.ready && !state.pending} onClick={() => void state.handlePost()}>
          {state.mutation.isPending ? t('common:states.posting') : t('receive.submit')}
        </Button>
      </div>
    </form>
  );
}
