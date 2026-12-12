import { useState } from 'react';
import { quotationExcess } from '@tezaccount/accounting-core';
import { billingTermsSchema, minorToDecimalString, type BillingAction } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { todayPktIsoDate } from '../../app/format-date';
import type { BillingDetails } from './quotation-billing.queries';

interface Props {
  data: BillingDetails;
  busy: boolean;
  submit: (action: BillingAction) => void;
}

export function BillingRequestForm({ data, busy, submit }: Props) {
  const { t } = useTranslation('sales');
  const [{ quoteVersion, policy, lines }] = useState(data);
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [terms, setTerms] = useState(() => lines.map(({ lineId, qty, unitPrice }) => ({ lineId, qty, unitPrice })));
  const mode = { strict: t('billing.strict'), warning: t('billing.warning'), approval: t('billing.approval') };
  const decisions = {
    invalid: t('billing.invalid'), same: t('billing.help'), strict: t('billing.blocked'), approval: t('billing.needsReview'),
    within: t('billing.within'), warning: t('billing.confirmWarning'),
  };
  const valid = terms.every(line => billingTermsSchema.safeParse(line).success);
  const decision = valid ? quotationExcess(policy, lines, terms) : 'invalid';
  const stale = data.quoteVersion !== quoteVersion || data.policy.version !== policy.version;
  const message = decision === 'warning' && !data.canApprove ? decisions.approval : decisions[decision];
  const allowed = !['strict', 'invalid', 'same'].includes(decision) && !stale;

  function change(lineId: string, field: 'qty' | 'unitPrice', value: string) {
    setTerms(terms.map(line => line.lineId === lineId ? { ...line, [field]: value } : line));
    setAcknowledged(false);
  }

  return (
    <div className="space-y-4">
      <div className="text-sm text-zinc-600 dark:text-zinc-300">
        {(['quantity', 'price'] as const).map(key => (
          <p key={key}>
            {key === 'quantity' ? t('billing.quantityRule') : t('billing.priceRule')} · {mode[policy[key].mode]} · {minorToDecimalString(BigInt(policy[key].toleranceBps))}%
          </p>
        ))}
      </div>
      {lines.map((line, index) => (
        <div key={line.lineId} className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
          <p className="text-sm font-medium wrap-anywhere">{index + 1}. {line.product} · {line.code}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">{t('billing.original', { qty: line.qty, price: line.unitPrice })}</p>
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('billing.qty')} inputMode="decimal" value={terms[index]?.qty ?? ''}
              onChange={e => change(line.lineId, 'qty', e.target.value)} />
            <Input label={t('billing.price')} inputMode="decimal" value={terms[index]?.unitPrice ?? ''}
              onChange={e => change(line.lineId, 'unitPrice', e.target.value)} />
          </div>
        </div>
      ))}
      <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-900/30 dark:text-amber-100">
        {stale ? t('billing.stale') : message}
      </p>
      <Input label={t('billing.reason')} maxLength={400} value={reason} onChange={e => setReason(e.target.value)} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 accent-emerald-600" checked={acknowledged} disabled={!allowed}
          onChange={e => setAcknowledged(e.target.checked)} />
        {t('billing.confirm')}
      </label>
      <Button disabled={busy || !allowed || !reason.trim() || !acknowledged} variant="primary"
        onClick={() => submit({ action: 'request', quoteVersion, policyVersion: policy.version, acknowledged, reason, lines: terms })}>
        {t('billing.submit')}
      </Button>
    </div>
  );
}

export function BillingReview({ data, busy, submit }: Props) {
  const { t } = useTranslation('sales');
  const [invoiceDate, setInvoiceDate] = useState(todayPktIsoDate);
  const request = data.active;

  if (!request) {
    return null;
  }

  const requestId = request.id;
  const pending = request.state === 'pending';

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium">{pending ? t('billing.waiting') : t('billing.ready')}</p>
      {data.lines.map((line, i) => {
        const change = request.lines.find(item => item.lineId === line.lineId);

        return (
          <div key={line.lineId} className="rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-700">
            <strong className="wrap-anywhere">{i + 1}. {line.product} · {line.code}</strong>
            <p>{t('billing.original', { qty: line.qty, price: line.unitPrice })}</p>
            <p>{t('billing.proposed', { qty: change?.qty, price: change?.unitPrice })}</p>
          </div>
        );
      })}
      <p className="text-sm wrap-anywhere">{t('billing.reason')} · {request.reason}</p>
      {!pending && data.canInvoice && (
        <Input label={t('billing.invoiceDate')} type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} />
      )}
      <div className="flex flex-wrap gap-2">
        {!pending && data.canInvoice && (
          <Button disabled={busy || !invoiceDate} variant="primary" onClick={() => submit({ action: 'invoice', requestId, invoiceDate })}>
            {t('billing.invoice')}
          </Button>
        )}
        {!pending && data.canOrder && (
          <Button disabled={busy} variant="outline" onClick={() => submit({ action: 'order', requestId })}>{t('billing.order')}</Button>
        )}
        {pending && !request.mine && data.canApprove && (
          <Button disabled={busy} variant="primary" onClick={() => submit({ action: 'approve', requestId })}>{t('billing.approve')}</Button>
        )}
        {!request.mine && data.canApprove && (
          <Button disabled={busy} variant="dangerOutline" onClick={() => submit({ action: 'reject', requestId })}>{t('billing.reject')}</Button>
        )}
        {request.mine && (
          <Button disabled={busy} variant="outline" onClick={() => submit({ action: 'withdraw', requestId })}>{t('billing.withdraw')}</Button>
        )}
      </div>
    </div>
  );
}
