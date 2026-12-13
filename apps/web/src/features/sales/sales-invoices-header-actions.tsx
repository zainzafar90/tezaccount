import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ChevronDown, FilePlus2, Layers, Receipt, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { Button, buttonClasses } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { FLYOUT_MOTION, FLYOUT_OPTION, FLYOUT_PANEL } from '../../components/ui/field-styles';

export interface SalesInvoicesHeaderActionsProps {
  returnsMode?: boolean;
  onNavigate: NavigateFn;
  onOpenBatch: () => void;
  onOpenQuickReturn: () => void;
}

export function SalesInvoicesHeaderActions({ returnsMode, onNavigate, onOpenBatch, onOpenQuickReturn }: SalesInvoicesHeaderActionsProps) {
  const { t } = useTranslation('sales');
  const createItems = [
    { label: t('invoices.menu.newInvoice'), onClick: () => onNavigate('new-invoice') },
    { label: t('invoices.menu.batchInvoices'), onClick: onOpenBatch },
    { label: t('invoices.menu.quoteOrder'), onClick: () => onNavigate('sales-quotation-workbench') },
  ];

  return (
    <>
      <Button size="sm" variant={returnsMode ? 'primary' : 'outline'} onClick={onOpenQuickReturn}>
        <RotateCcw className="size-3.5" /> {t('invoices.returnClaim')}
      </Button>
      {!returnsMode && (
        <Button size="sm" onClick={onOpenBatch}>
          <Layers className="size-3.5" /> {t('invoices.batchInvoices')}
        </Button>
      )}
      <Button size="sm" onClick={() => onNavigate('record-receipt')}>
        <Receipt className="size-3.5" /> {t('invoices.recordReceipt')}
      </Button>
      <Menu>
        <MenuButton className={buttonClasses(returnsMode ? 'outline' : 'primary', 'sm')}>
          <FilePlus2 className="size-3.5" />
          <span>{t('invoices.createNew')}</span>
          <ChevronDown className="size-3.5" />
        </MenuButton>
        <MenuItems transition anchor={{ to: 'bottom end', gap: 4, padding: 12 }} className={cn('z-[70] min-w-48', FLYOUT_PANEL, FLYOUT_MOTION)}>
          {createItems.map((item) => (
            <MenuItem key={item.label}>
              <button type="button" onClick={item.onClick} className={cn('w-full text-start', FLYOUT_OPTION)}>
                {item.label}
              </button>
            </MenuItem>
          ))}
        </MenuItems>
      </Menu>
    </>
  );
}
