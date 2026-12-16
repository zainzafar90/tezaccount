import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { minorToDecimalString } from '@tezaccount/shared';
import { todayPktIsoDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SectionHeader } from '../../components/ui/section-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { useSessionQuery } from '../auth/auth.queries';
import { ReviewOption } from '../governance/document-review';
import { InlineReceiptPanel } from '../sales/inline-receipt-panel';
import { InvoicePrintModal, type PrintTemplateKind } from '../sales/invoice-print-modal';
import { createEmptySalesLine } from '../sales/sales-lines/sales-line-draft.reducer';
import { memberToSearchProductHit, mergeMatrixRows, type MatrixLinePick } from '../masters/family-matrix-grid';
import { SalesLinesEditor } from '../sales/sales-lines/sales-lines-editor';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { QuotationPrintModal } from './quotation-print-modal';
import { QuotationWorkbenchActions } from './quotation-workbench-actions';
import { QuotationWorkbenchHeader } from './quotation-workbench-header';
import { useQuotationWorkbench } from './use-quotation-workbench';

export interface QuotationWorkbenchPageProps {
  onNavigate: NavigateFn;
  quoteId?: string;
  initialDocType?: 'SQ' | 'SO';
}

export function QuotationWorkbenchPage({ onNavigate, quoteId, initialDocType = 'SQ' }: QuotationWorkbenchPageProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['sales', 'common']);
  const sessionQuery = useSessionQuery();
  const smartQuery = useSmartSettings();
  const wb = useQuotationWorkbench(onNavigate, quoteId, initialDocType);
  const { formProps, postButtonProps } = usePostingForm(() => {
    if (wb.isBusy) {
      return;
    }

    if (wb.hasPendingApproveFlow) {
      void wb.handleApproveAndPost();
    } else if (wb.isEditable || wb.hasPendingSaveFlow) {
      void wb.handleSaveAndClose();
    }
  });

  if (quoteId && wb.detailQuery.isError && !wb.detailQuery.data) {
    return (
      <QueryErrorState
        title={t('quotations.loadFailed')}
        error={wb.detailQuery.error}
        onRetry={() => void wb.detailQuery.refetch()}
      />
    );
  }

  if (quoteId && wb.detailQuery.isPending && !wb.detailQuery.data) {
    return <PageSkeleton variant="form" label={t('quotations.loading')} />;
  }

  const d = wb.d;
  const fallbackSummary = d ? { creditLimit: d.customer.creditLimit, openBalance: d.customer.openBalance } : null;
  const custSummary = wb.selectedCustomer
    ? { creditLimit: wb.selectedCustomer.creditLimit ?? 0, openBalance: wb.custStmt.data?.closingBalance }
    : fallbackSummary;
  const customerFallback = d ? { value: d.customer.id, label: d.customer.name, description: d.customer.accountNumber } : undefined;
  const backSection = wb.docType === 'SO' ? 'sales-orders' : 'sales-quotations';
  const newTitle = wb.docType === 'SO' ? t('pipeline.newOrder') : t('pipeline.newQuotation');

  function handleMatrixAdd(picks: MatrixLinePick[]) {
    wb.setSelectedProducts((prev) => {
      const next = new Map(prev);

      for (const pick of picks) {
        next.set(pick.member.id, memberToSearchProductHit(pick.member, pick.familyName));
      }

      return next;
    });
    wb.setLines((prev) =>
      mergeMatrixRows(
        prev,
        picks,
        (pick, idx) => ({ ...createEmptySalesLine(`qmx-${Date.now()}-${idx}`), productId: pick.member.id, qty: String(pick.qty) }),
        (row) => !row.productId && !row.unitPrice.trim()
      )
    );
  }

  return (
    <form {...formProps} className="space-y-5">
      <SectionHeader
        title={d ? d.quotation.docNumber : newTitle}
        subtitle={t('quotations.workbenchSubtitle')}
        badge={d ? (
          <>
            <StatusBadge status={d.quotation.status} />
            {d.quotation.updatedAt && (
              <span className="text-xs text-ui-fg-muted">
                {t('common:fields.updated')} <DateText value={todayPktIsoDate(new Date(d.quotation.updatedAt))} />
              </span>
            )}
          </>
        ) : undefined}
        actions={(
          <Button type="button" size="xs" variant="outline" onClick={() => onNavigate(backSection)}>
            <ArrowLeft className="size-3.5 rtl:rotate-180" /> {t('pipeline.quotations')}
          </Button>
        )}
      />

      <QuotationWorkbenchHeader
        docType={wb.docType} isNew={wb.isNew} isEditable={wb.isEditable} customerId={wb.customerId}
        customerFallback={customerFallback} selectedCustomerSummary={custSummary}
        docDate={wb.docDate} dueDate={wb.dueDate} reference={wb.reference}
        salespersonId={wb.salespersonId} notes={wb.notes}
        salespeople={wb.regQuery.data?.salespeople ?? []} currencyPrefix={currencyPrefix}
        onChangeDocType={wb.setDocType}
        onSelectCustomer={(id, hit) => {
          wb.setCustomerId(id);
          wb.setSelectedCustomer(hit ?? null);
        }}
        onChangeDocDate={wb.setDocDate} onChangeDueDate={wb.setDueDate}
        onChangeReference={wb.setReference} onChangeSalesperson={wb.setSalespersonId} onChangeNotes={wb.setNotes}
      />

      {d?.lines.some(line => line.billedQty) && (
        <div className="space-y-1 rounded-lg border border-zinc-300 px-4 py-3 text-sm dark:border-zinc-700">
          <strong>{t('billing.postedQty')}</strong>
          {d.lines.filter(line => line.billedQty).map(line => (
            <p key={line.id}>{line.lineNo}. {line.productName} · {t('billing.original', { qty: line.qty, price: line.unitPrice })} · {line.billedQty}</p>
          ))}
        </div>
      )}

      <SalesLinesEditor
        kind="quotation" lines={wb.lines} selectedProducts={wb.effectiveProducts} readOnly={!wb.isEditable}
        fallbackProductOptions={wb.fallbackProducts} businessUnits={wb.regQuery.data?.businessUnits}
        currencyPrefix={currencyPrefix} defaultCustomerDiscountPct={wb.defaultDisc}
        persistedDocument={!wb.isEditable && d ? { total: d.quotation.total, totalQty: d.quotation.totalQty, lineTotalsByKey: new Map(d.lines.map((l) => [l.id, l.lineTotal])) } : undefined}
        canViewCost={Boolean(sessionQuery.data?.canViewCost)}
        onAddLine={() => wb.setLines((p) => [...p, createEmptySalesLine(`ql-${Date.now()}-${p.length}`)])}
        onAddMatrixRows={handleMatrixAdd}
        onSelectProduct={(idx, productId, hit) => {
          if (hit) {
            wb.setSelectedProducts((prev) => new Map(prev).set(productId, hit));
          }

          wb.setLines((p) => p.map((r, i) => (i === idx ? { ...r, productId, lotId: '' } : r)));
        }}
        onUpdateLine={(idx, patch) => wb.setLines((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))}
        onRemoveLine={(idx) => wb.setLines((p) => p.filter((_, i) => i !== idx))}
      />

      {wb.isNew && <ReviewOption checked={wb.requestApproval} disabled={wb.isSubmissionLocked} onChange={wb.setRequestApproval} />}
      {wb.docType === 'SQ' && !wb.requestApproval && (wb.isEditable || wb.hasPendingApproveFlow) && (
        <InlineReceiptPanel
          isOpen={wb.rcp.open} disabled={wb.isSubmissionLocked} onToggle={() => wb.setRcp((r) => ({ ...r, open: !r.open }))}
          bankAccounts={wb.regQuery.data?.bankAccounts ?? []} activeBank={wb.activeBank}
          mode={wb.rcp.mode} amount={wb.rcp.amount} estimatedTotal={minorToDecimalString(wb.totals.estimatedTotalMinor)} currencyPrefix={currencyPrefix}
          onChangeBank={(bank) => wb.setRcp((r) => ({ ...r, bank }))}
          onChangeMode={(mode) => wb.setRcp((r) => ({ ...r, mode }))}
          onChangeAmount={(amount) => wb.setRcp((r) => ({ ...r, amount }))}
        />
      )}

      <QuotationWorkbenchActions
        postButtonProps={postButtonProps}
        requestApproval={wb.requestApproval} docType={wb.docType} isEditable={wb.isEditable}
        hasPendingCreate={wb.hasPendingSaveFlow} hasPendingApproval={wb.hasPendingApproveFlow}
        isBusy={wb.isBusy} quoteId={wb.activeQuoteId}
        convertedInvoiceId={d?.quotation.convertedInvoiceId} status={d?.quotation.status}
        onCancel={() => onNavigate(backSection)}
        onSaveAndClose={() => void wb.handleSaveAndClose()}
        onSaveAndPrint={() => void wb.handleSaveAndPrint()}
        onApproveAndPost={() => void wb.handleApproveAndPost()}
        onReopen={wb.activeQuoteId ? () => void wb.actionMut.mutateAsync({ quoteId: wb.activeQuoteId ?? '', action: 'reopen' }) : undefined}
        onViewConvertedInvoice={(invId) => wb.setPostedInvoiceId(invId)}
      />

      <QuotationPrintModal quoteId={wb.printQuoteId} onClose={() => wb.setPrintQuoteId(null)} />
      <InvoicePrintModal
        invoiceId={wb.postedInvoiceId}
        initialTemplate={(smartQuery.data?.preferences.defaultInvoiceTemplate ?? 'mini') as PrintTemplateKind}
        onClose={() => {
          wb.setPostedInvoiceId(null);
          onNavigate('sales-quotations');
        }}
      />
    </form>
  );
}
