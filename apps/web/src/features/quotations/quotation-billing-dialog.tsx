import { RowAction } from '../../components/ui/action-menu';
import { useRef, useState } from 'react';
import type { BillingAction, BillingPolicy } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { useSessionQuery } from '../auth/auth.queries';
import { hasSessionPermission } from '../auth/auth.api';
import { useQuotationBilling } from './quotation-billing.queries';
import { BillingRequestForm, BillingReview } from './quotation-increase-form';
import { QuotationPolicyForm } from './quotation-policy-form';

interface Target {
  id: string;
  docNumber: string;
}

function BillingDialog({ quote, close }: { quote?: Target; close: () => void }) {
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

export function useQuotationBillingRequest() {
  const { t } = useTranslation('sales');
  const [quote, setQuote] = useState<Target>();
  const { data: session } = useSessionQuery();
  const canRequest = hasSessionPermission(session, 'sales_quotations', 'modify') || hasSessionPermission(session, 'sales_quotations', 'approve');

  return {
    action: (row: Target) => canRequest && <RowAction onClick={() => setQuote(row)}>{t('billing.title')}</RowAction>,
    dialog: quote && <BillingDialog quote={quote} close={() => setQuote(undefined)} />,
  };
}

export function QuotationBillingButton() {
  const { t } = useTranslation('sales');
  const [open, setOpen] = useState(false);
  const { data: session } = useSessionQuery();

  if (!session?.isOrgAdmin && session?.actorRole !== 'owner') {
    return null;
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('billing.policy')}</Button>
      {open && <BillingDialog close={() => setOpen(false)} />}
    </>
  );
}
