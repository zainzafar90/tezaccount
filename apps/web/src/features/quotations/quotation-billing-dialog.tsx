import { useRef, useState } from 'react';
import { minorToDecimalString, toMinor, type BillingAction, type BillingPolicy } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { useSessionQuery } from '../auth/auth.queries';
import { hasSessionPermission } from '../auth/auth.api';
import { useQuotationBilling } from './quotations.queries';
import { BillingRequestForm, BillingReview } from './quotation-increase-form';

export interface QuotationBillingTarget {
  id: string;
  docNumber: string;
}

const percentage = (value: number) => minorToDecimalString(BigInt(value));
const parse = (text: string) => /^\d{1,3}(\.\d{1,2})?$/.test(text) ? Number(toMinor(text)) : -1;

function QuotationPolicyForm({ policy, busy, save }: { policy: BillingPolicy; busy: boolean; save: (value: BillingPolicy) => void }) {
  const { t } = useTranslation('sales');
  const [original] = useState(policy);
  const [modes, setModes] = useState({ price: original.price.mode, quantity: original.quantity.mode });
  const [values, setValues] = useState({
    quantity: percentage(original.quantity.toleranceBps), price: percentage(original.price.toleranceBps),
  });
  const positions = ['quantity', 'price'] as const;
  const invalid = positions.some(key => parse(values[key]) < 0 || parse(values[key]) > 10000);
  const options = [
    { value: 'strict', label: t('billing.strict') },
    { value: 'warning', label: t('billing.warning') },
    { value: 'approval', label: t('billing.approval') },
  ];

  return (
    <div className="space-y-5">
      <p className="text-sm text-ui-fg-subtle">{t('billing.policyHelp')}</p>
      {positions.map(key => (
        <div key={key} className="grid gap-3 rounded-lg border border-ui-border-base p-4 sm:grid-cols-[3fr_2fr]">
          <Select
            label={key === 'quantity' ? t('billing.quantityRule') : t('billing.priceRule')}
            options={options} value={modes[key]}
            onChange={value => setModes({ ...modes, [key]: value })}
          />
          <Input
            label={key === 'quantity' ? t('billing.quantityTolerance') : t('billing.priceTolerance')}
            inputMode="decimal" value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })}
          />
        </div>
      ))}
      {invalid && <p className="text-sm text-red-600 dark:text-red-300">{t('billing.invalidPercent')}</p>}
      {policy.version !== original.version && <p role="alert">{t('billing.stale')}</p>}
      <Button
        variant="primary" disabled={busy || invalid || policy.version !== original.version}
        onClick={() => save({
          version: original.version,
          quantity: { mode: modes.quantity, toleranceBps: parse(values.quantity) },
          price: { mode: modes.price, toleranceBps: parse(values.price) },
        })}
      >
        {t('billing.save')}
      </Button>
    </div>
  );
}

export function QuotationBillingDialog({ quote, close }: { quote?: QuotationBillingTarget; close: () => void }) {
  const { t } = useTranslation('sales');
  const { query, mutation } = useQuotationBilling(quote?.id);
  const submitting = useRef(false);
  const data = query.data;
  const busy = mutation.isPending;

  async function submit(input: BillingPolicy | BillingAction) {
    if (submitting.current) {
      return;
    }

    submitting.current = true;

    try {
      const response = await mutation.mutateAsync(input);
      const number = response.invoice?.invoiceNumber ?? response.order?.docNumber;

      if (number || !quote) {
        toast.success(number ? t('billing.created', { number }) : t('billing.saved'), { position: 'top-center' });
        close();
      }
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      submitting.current = false;
    }
  }

  return (
    <SheetDialog
      isOpen title={quote ? t('billing.title') : t('billing.policy')} subtitle={quote?.docNumber}
      onClose={() => !busy && close()}
    >
      {query.isLoading && <p>{t('quotations.loading')}</p>}
      {query.isError && <QueryErrorState title={t('quotations.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}
      {data && !query.isError && (
        <>
          {!quote && data.canManage && <QuotationPolicyForm policy={data.policy} busy={busy} save={submit} />}
          {quote && data.active && <BillingReview data={data} busy={busy} submit={submit} />}
          {quote && !data.active && data.canRequest && <BillingRequestForm data={data} busy={busy} submit={submit} />}
          {(!quote && !data.canManage || quote && !data.canRequest) && <p>{t('billing.denied')}</p>}
        </>
      )}
    </SheetDialog>
  );
}

export function useQuotationBillingAccess() {
  const { data: session } = useSessionQuery();

  return {
    canRequest: hasSessionPermission(session, 'sales_quotations', 'modify') || hasSessionPermission(session, 'sales_quotations', 'approve'),
    canManage: Boolean(session?.isOrgAdmin || session?.actorRole === 'owner'),
  };
}

export function QuotationBillingButton() {
  const { t } = useTranslation('sales');
  const [open, setOpen] = useState(false);
  const { canManage } = useQuotationBillingAccess();

  if (!canManage) {
    return null;
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t('billing.policy')}
      </Button>
      {open && <QuotationBillingDialog close={() => setOpen(false)} />}
    </>
  );
}
