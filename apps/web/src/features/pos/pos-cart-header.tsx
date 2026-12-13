import { ShoppingCart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { SettlementToggle } from '../sales/settlement-toggle';
import type { PosCheckoutDraft } from './pos-cart-storage';

export interface PosCartHeaderProps {
  count: number;
  isCredit: boolean;
  cartTotal: number;
  currencyPrefix: string;
  allowPosCreditSales: boolean;
  disabled: boolean;
  onPatchDraft: (patch: Partial<PosCheckoutDraft>) => void;
}

export function PosCartHeader({ count, isCredit, cartTotal, currencyPrefix, allowPosCreditSales, disabled, onPatchDraft }: PosCartHeaderProps) {
  const { t } = useTranslation('pos');

  return (
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-ui-border-base px-4 py-2.5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ui-fg-base">
        <ShoppingCart className="size-4" />
        <span>{t('cart.heading', { count })}</span>
      </h2>

      {allowPosCreditSales ? (
        <SettlementToggle
          value={isCredit ? 'later' : 'now'}
          nowLabel={t('settlement.cash')}
          laterLabel={t('settlement.credit')}
          ariaLabel={t('settlement.label')}
          disabled={disabled}
          onChange={(next) => {
            if ((next === 'later') === isCredit) {
              return;
            }

            onPatchDraft(next === 'later' ? { saleType: 'credit', tendered: '' } : { saleType: 'paid' });
          }}
        />
      ) : (
        <span className="font-mono-num text-sm font-bold text-ui-fg-base" dir="ltr">
          {formatDisplayCurrency(cartTotal, currencyPrefix)}
        </span>
      )}
    </header>
  );
}
