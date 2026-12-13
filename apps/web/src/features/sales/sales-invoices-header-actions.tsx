import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ChevronDown, FilePlus2, Layers, Receipt, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';

export interface SalesInvoicesHeaderActionsProps {
  returnsMode?: boolean;
  onNavigate: NavigateFn;
  onOpenBatch: () => void;
  onOpenQuickReturn: () => void;
}

const MENU_ITEM_CLASS = 'block w-full cursor-pointer rounded-md px-2.5 py-1.5 text-start text-[13px] font-medium text-[var(--ui-fg-base)] data-focus:bg-[var(--ui-bg-base-hover)]';

export function SalesInvoicesHeaderActions({ returnsMode, onNavigate, onOpenBatch, onOpenQuickReturn }: SalesInvoicesHeaderActionsProps) {
  const { t } = useTranslation('sales');
  const session = useSessionQuery().data;
  const canReturnOrClaim = !session
    || hasSessionPermission(session, 'sales_credits', 'add')
    || hasSessionPermission(session, 'customer_claims', 'add');
  const canCreateInvoice = !session || hasSessionPermission(session, 'sales_invoices', 'add');
  const canCreateQuote = !session || hasSessionPermission(session, 'sales_quotations', 'add');
  const canRecordReceipt = !session || hasSessionPermission(session, 'tranche_receipts', 'add');
  const hasCreateMenu = canCreateInvoice || canCreateQuote;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canReturnOrClaim && (
        <Button size="xs" variant={returnsMode ? 'primary' : 'outline'} onClick={onOpenQuickReturn}>
          <RotateCcw className="size-3.5" /> {t('invoices.returnClaim')}
        </Button>
      )}
      {!returnsMode && canCreateInvoice && (
        <Button size="xs" variant="outline" onClick={onOpenBatch}>
          <Layers className="size-3.5" /> {t('invoices.batchInvoices')}
        </Button>
      )}
      {canRecordReceipt && (
        <Button size="xs" variant="outline" onClick={() => onNavigate('record-receipt')}>
          <Receipt className="size-3.5" /> {t('invoices.recordReceipt')}
        </Button>
      )}
      {hasCreateMenu && (
        <Menu>
          <MenuButton
            className={
              returnsMode
                ? 'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--ui-bg-base)] px-2.5 text-xs font-medium text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)] transition-colors hover:bg-[var(--ui-bg-base-hover)]'
                : 'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 text-xs font-medium text-white shadow-[var(--ui-shadow-btn-primary)] transition-colors hover:bg-emerald-500'
            }
          >
            <FilePlus2 className="size-3.5" />
            <span>{t('invoices.createNew')}</span>
            <ChevronDown className="size-3.5" />
          </MenuButton>
          <MenuItems
            anchor={{ to: 'bottom end', gap: 6, padding: 12 }}
            className="z-[60] w-52 rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-base)] p-1 shadow-[var(--ui-elevation-flyout)] focus:outline-none"
          >
            {canCreateInvoice && (
              <MenuItem>
                <button type="button" onClick={() => onNavigate('new-invoice')} className={MENU_ITEM_CLASS}>
                  {t('invoices.menu.newInvoice')}
                </button>
              </MenuItem>
            )}
            {canCreateInvoice && (
              <MenuItem>
                <button type="button" onClick={onOpenBatch} className={MENU_ITEM_CLASS}>
                  {t('invoices.menu.batchInvoices')}
                </button>
              </MenuItem>
            )}
            {canCreateQuote && (
              <MenuItem>
                <button type="button" onClick={() => onNavigate('sales-quotation-workbench')} className={MENU_ITEM_CLASS}>
                  {t('invoices.menu.quoteOrder')}
                </button>
              </MenuItem>
            )}
          </MenuItems>
        </Menu>
      )}
    </div>
  );
}
