import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Button } from '../../components/ui/button';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { DocumentDraftPanel } from '../drafts/document-draft-panel';
import { ReceivePaymentAmount, ReceivePaymentMethod } from './receive-payment-fields';
import { ReceivePaymentAllocation } from './receive-payment-options';
import { classifyReceiveKey, focusNextField } from './receive-payment-request';
import { useReceivePayment } from './use-receive-payment';

export interface ReceivePaymentDrawerProps {
  partyId?: string;
  invoiceId?: string;
  open: boolean;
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

function ReceivePaymentForm({ partyId, invoiceId, onClose }: Omit<ReceivePaymentDrawerProps, 'open'>) {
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
      <QueryErrorState title={t('receive.loadFailed')} error={state.khata.error ?? state.bankQuery.error} onRetry={state.retryLoad} />
    );
  }

  return (
    <form onSubmit={(e) => e.preventDefault()} onKeyDown={handleKeyDown} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pe-1">
        <DocumentDraftPanel
          state={state.drafts}
          payload={{
            kind: 'receipt',
            values: state.effective,
            picks: state.picks,
            manualSplits: state.effective.splitMode === 'manual' ? state.manualSplits : undefined,
            manualInvoiceId: state.effective.splitMode === 'manual' ? (state.manualInvoice?.id ?? '') : undefined,
          }}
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

          <ReceivePaymentAmount state={state} />
          <ReceivePaymentMethod state={state} />
          <ReceivePaymentAllocation state={state} />
        </fieldset>

        {state.pending && <ReceivePaymentRetryNotice onStartOver={state.startOver} />}
      </div>

      <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-ui-border-base bg-ui-bg-base pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
        <Button type="button" variant="primary" disabled={!state.ready && !state.pending} onClick={() => void state.handlePost()}>
          {state.mutation.isPending ? t('common:states.posting') : t('receive.submit')}
        </Button>
      </div>
    </form>
  );
}

export function ReceivePaymentDrawer({ partyId, invoiceId, open, onClose }: ReceivePaymentDrawerProps) {
  const { t } = useTranslation('ledger');

  return (
    <SheetDialog isOpen={open} title={t('gotPayment')} size="lg" layout="fill" onClose={onClose}>
      <ReceivePaymentForm partyId={partyId} invoiceId={invoiceId} onClose={onClose} />
    </SheetDialog>
  );
}
