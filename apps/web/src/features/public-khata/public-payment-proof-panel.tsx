import { useState } from 'react';
import { Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { fetchWithNetworkError } from '../../app/http-client';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';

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

  async function handleSubmit(e: React.FormEvent) {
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
