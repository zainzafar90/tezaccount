import { useState, type FormEvent } from 'react';
import type { ParseKeys } from 'i18next';
import { Receipt, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { fetchWithNetworkError } from '../../app/http-client';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { InvoiceView, ReceiptView } from '../khata/khata.types';

const STATUS_KEYS: Record<string, ParseKeys<'ledger'>> = {
  paid: 'public.status.paid',
  partially_paid: 'public.status.partially_paid',
  approved: 'public.status.approved',
  draft: 'public.status.draft',
  voided: 'public.status.voided',
};

export interface PublicInvoiceCardProps {
  invoice: InvoiceView;
  currencyPrefix: string;
}

export function PublicInvoiceCard({ invoice, currencyPrefix }: PublicInvoiceCardProps) {
  const { t } = useTranslation('ledger');

  return (
    <div className="rounded-lg border border-ui-border-base p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="size-4 text-ui-fg-muted" />
          <span dir="ltr" className="font-mono-num text-sm font-semibold text-ui-fg-base">
            {invoice.invoiceNumber}
          </span>
          <span dir="ltr" className="font-mono-num text-xs text-ui-fg-muted">
            {formatDisplayDate(invoice.invoiceDate)}
          </span>
          <Badge color={invoice.status === 'paid' ? 'emerald' : 'amber'}>
            {t(STATUS_KEYS[invoice.status] ?? 'public.status.unknown')}
          </Badge>
        </div>
        <span className="font-mono-num text-sm font-medium text-ui-fg-base">
          {t('public.open', { amount: formatDisplayCurrency(invoice.balanceDue, currencyPrefix) })}
        </span>
      </div>

      <div className="mt-3 divide-y divide-ui-border-base border-t border-ui-border-base pt-2 text-xs">
        {invoice.lines.map((line) => (
          <div key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span className="text-ui-fg-subtle">
              {line.productName} × {line.qty}{' '}
              <span className="text-ui-fg-muted">({line.businessUnitName})</span>
            </span>
            <div className="flex items-center gap-2">
              {line.claimExpiresAt && (
                <Badge color="emerald">{t('invoice.claimUntil', { date: formatDisplayDate(line.claimExpiresAt) })}</Badge>
              )}
              <span className="font-mono-num font-semibold text-ui-fg-base">
                {formatDisplayCurrency(line.lineTotal, currencyPrefix)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PublicReceiptsSection({ receipts, currencyPrefix }: { receipts: ReceiptView[]; currencyPrefix: string }) {
  const { t } = useTranslation('ledger');

  return (
    <section className="space-y-2.5">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-ui-fg-muted">
        {t('trancheReceiptsTitle')} ({receipts.length})
      </h2>
      {receipts.length === 0 ? (
        <p className="text-sm text-ui-fg-muted">{t('public.noPayments')}</p>
      ) : (
        receipts.map((rec) => (
          <div
            key={rec.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3.5 py-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span dir="ltr" className="font-mono-num font-medium text-ui-fg-base">{rec.voucherNo}</span>
              <span dir="ltr" className="font-mono-num font-medium text-ui-fg-base">
                +{formatDisplayCurrency(rec.totalSettled, currencyPrefix)}
              </span>
              <span dir="ltr" className="font-mono-num text-ui-fg-muted">
                {formatDisplayDate(rec.paymentDate)}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {rec.allocations.map((alloc) => (
                <Badge key={`${rec.id}-${alloc.invoiceId}-${alloc.businessUnitId}`} color="zinc">
                  {alloc.businessUnitName}: {alloc.allocated.toLocaleString()}
                </Badge>
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  );
}

export interface PublicPaymentProofPanelProps {
  token: string;
}

type ProofStatus = { kind: 'submitted' } | { kind: 'httpError'; status: number } | { kind: 'networkError' };

export function PublicPaymentProofPanel({ token }: PublicPaymentProofPanelProps) {
  const { t } = useTranslation('ledger');
  const [provider, setProvider] = useState('bank_transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [status, setStatus] = useState<ProofStatus | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function proofStatusText(value: ProofStatus): string {
    if (value.kind === 'submitted') {
      return t('public.proof.submitted');
    }

    if (value.kind === 'httpError') {
      return t('public.proof.failed', { status: value.status });
    }

    return t('public.proof.networkError');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatus(null);

    try {
      const res = await fetchWithNetworkError(`/api/public/khata/${encodeURIComponent(token)}/notify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, referenceNo, amountMajor }),
      });

      if (!res.ok) {
        setStatus({ kind: 'httpError', status: res.status });

        return;
      }

      setReferenceNo('');
      setAmountMajor('');
      setStatus({ kind: 'submitted' });
    } catch {
      setStatus({ kind: 'networkError' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-4 print:hidden">
      <p className="text-xs font-semibold uppercase tracking-wider text-ui-fg-subtle">
        {t('public.proof.title')}
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Select
          value={provider}
          onChange={setProvider}
          options={[
            { value: 'bank_transfer', label: t('public.proof.bank') },
            { value: 'jazzcash', label: 'JazzCash' },
            { value: 'easypaisa', label: 'EasyPaisa' },
            { value: 'card', label: t('public.proof.card') },
          ]}
        />
        <Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder={t('public.proof.reference')} required />
        <Input type="number" step="0.01" min="1" value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} placeholder={t('public.proof.amount')} required />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="submit" size="xs" variant="dark" disabled={submitting}>
          <Send className="size-3" /> {submitting ? t('public.proof.sending') : t('public.proof.notify')}
        </Button>
        {status && <span className={status.kind === 'submitted' ? 'text-xs text-ui-tag-green-text' : 'text-xs text-ui-fg-error'}>{proofStatusText(status)}</span>}
      </div>
    </form>
  );
}
