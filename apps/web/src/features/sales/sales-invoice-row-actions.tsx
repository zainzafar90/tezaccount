import { useReviewMode } from '../../app/review-mode';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { MoreHorizontal, Printer } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/ui/status-badge';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import type { PrintTemplateKind } from './invoice-print-modal';

type SalesKey = ParseKeys<'sales'>;

const PRINT_OPTIONS: Array<{ labelKey: SalesKey; tpl: PrintTemplateKind }> = [
  { labelKey: 'rowActions.printMini', tpl: 'mini' },
  { labelKey: 'rowActions.printUrdu', tpl: 'urdu' },
  { labelKey: 'rowActions.printA4', tpl: 'a4_en' },
  { labelKey: 'rowActions.costBreakdown', tpl: 'journal_fifo' },
  { labelKey: 'print.templates.deliveryNote', tpl: 'delivery_note' },
];

export interface SalesInvoiceRowActionsProps {
  invoice: {
    id: string;
    docType: string;
    invoiceNumber: string;
    invoiceDate: string;
    status: string;
    total: number;
    paid: number;
    credited: number;
    balanceDue: number;
  };
  defaultTpl: PrintTemplateKind;
  showVoidBadge?: boolean;
  onPrint: (tpl: PrintTemplateKind, manualStyle?: boolean) => void;
  onRecordReceipt: () => void;
  onDuplicate: () => void;
  onQuickReturn?: () => void;
  onIssueCredit: () => void;
  onOffsetCredit?: () => void;
  onVoid: (target: VoidDocumentTarget) => void;
}

export function SalesInvoiceRowActions({
  invoice,
  defaultTpl,
  showVoidBadge = false,
  onPrint,
  onRecordReceipt,
  onDuplicate,
  onQuickReturn,
  onIssueCredit,
  onOffsetCredit,
  onVoid,
}: SalesInvoiceRowActionsProps) {
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const canVoid = !review && invoice.docType === 'SI' && invoice.status === 'approved' && invoice.paid === 0 && invoice.credited === 0;
  const canRecordReceipt = !review && invoice.docType === 'SI' && invoice.status !== 'voided' && invoice.balanceDue > 0;
  const canIssueCredit = !review && invoice.docType === 'SI' && invoice.status !== 'voided' && invoice.status !== 'draft';
  const canOffsetCredit = !review && invoice.docType === 'SC' && invoice.status !== 'voided' && invoice.total - invoice.credited > 0.005;

  return (
    <td className="whitespace-nowrap px-3.5 py-2 text-end">
      <div className="inline-flex items-center justify-end gap-1">
        {showVoidBadge && <StatusBadge status="voided" />}
        <button
          type="button"
          aria-label={t('common:actions.print')}
          title={t('common:actions.print')}
          onClick={() => onPrint(defaultTpl)}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
        >
          <Printer className="size-3.5" />
        </button>

        <Menu>
          <MenuButton
            aria-label={t('common:fields.actions')}
            title={t('common:fields.actions')}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <MoreHorizontal className="size-4" />
          </MenuButton>

          <MenuItems
            transition
            anchor={{ to: 'bottom end', gap: 4, padding: 12 }}
            className="z-[80] w-52 origin-top-right rounded-lg bg-[var(--ui-bg-base)] p-1 text-start shadow-[var(--ui-elevation-flyout)] transition-[transform,opacity] duration-150 focus:outline-none data-closed:scale-95 data-closed:opacity-0"
          >
            {PRINT_OPTIONS.map((opt) => (
              <MenuItem key={opt.tpl}>
                <button
                  type="button"
                  onClick={() => onPrint(opt.tpl, true)}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-[13px]/5 text-[var(--ui-fg-base)] data-focus:bg-[var(--ui-bg-base-hover)]"
                >
                  {t(opt.labelKey)}
                </button>
              </MenuItem>
            ))}

            {!review && invoice.docType === 'SI' && (
              <MenuItem>
                <button
                  type="button"
                  onClick={onDuplicate}
                  className="mt-1 block w-full cursor-pointer border-t border-[var(--ui-border-base)] px-2 pt-2 pb-1.5 text-start text-[13px]/5 font-medium text-[var(--ui-fg-base)] data-focus:bg-[var(--ui-bg-base-hover)]"
                >
                  {t('rowActions.duplicate')}
                </button>
              </MenuItem>
            )}

            {canRecordReceipt && (
              <MenuItem>
                <button
                  type="button"
                  onClick={onRecordReceipt}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium text-emerald-700 data-focus:bg-emerald-50 dark:text-emerald-400 dark:data-focus:bg-emerald-500/10"
                >
                  {t('invoices.recordReceipt')} <span className="inline-block rtl:rotate-180">&rarr;</span>
                </button>
              </MenuItem>
            )}

            {canIssueCredit && onQuickReturn && (
              <MenuItem>
                <button
                  type="button"
                  onClick={onQuickReturn}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium text-amber-700 data-focus:bg-amber-50 dark:text-amber-400 dark:data-focus:bg-amber-500/10"
                >
                  {t('invoices.returnClaim')}
                </button>
              </MenuItem>
            )}

            {canIssueCredit && (
              <MenuItem>
                <button
                  type="button"
                  onClick={onIssueCredit}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium text-amber-700 data-focus:bg-amber-50 dark:text-amber-400 dark:data-focus:bg-amber-500/10"
                >
                  {t('rowActions.issueCredit')}
                </button>
              </MenuItem>
            )}

            {canOffsetCredit && onOffsetCredit && (
              <MenuItem>
                <button
                  type="button"
                  onClick={onOffsetCredit}
                  className="mt-1 block w-full cursor-pointer border-t border-[var(--ui-border-base)] px-2 pt-2 pb-1.5 text-start text-[13px]/5 font-medium text-emerald-700 data-focus:bg-emerald-50 dark:text-emerald-400 dark:data-focus:bg-emerald-500/10"
                >
                  {t('rowActions.applyCredit')}
                </button>
              </MenuItem>
            )}

            {canVoid && (
              <MenuItem>
                <button
                  type="button"
                  onClick={() =>
                    onVoid({
                      title: t('rowActions.voidTitle', { number: invoice.invoiceNumber }),
                      endpoint: `/api/sales/invoices/${encodeURIComponent(invoice.id)}/void`,
                      voucherNo: invoice.invoiceNumber,
                      defaultDate: invoice.invoiceDate,
                    })
                  }
                  className="mt-1 block w-full cursor-pointer border-t border-[var(--ui-border-base)] px-2 pt-2 pb-1.5 text-start text-[13px]/5 font-medium text-rose-600 data-focus:bg-rose-50 dark:text-rose-400 dark:data-focus:bg-rose-500/10"
                >
                  {t('rowActions.voidInvoice')}
                </button>
              </MenuItem>
            )}
          </MenuItems>
        </Menu>
      </div>
    </td>
  );
}
