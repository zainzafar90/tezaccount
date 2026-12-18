import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { LocaleProvider } from '../../app/locale-context';
import { changeAppLocale } from '../../i18n';
import { PosCartPanel } from './pos-cart-panel';
import { EMPTY_POS_DRAFT } from './pos-cart-storage';
import { shouldShowPosPendingRetry } from './pos-checkout-payload';

const noop = () => undefined;
const banks = [{ code: '110201', name: 'Cash Drawer' }];
const cart = [{ productId: 'p1', name: 'Longi 585W Panel', unitPrice: 22500, qty: 1 }];

function renderCartPanel(state: { isBusy: boolean; hasPendingRetry: boolean; pendingRetryIsCredit?: boolean }) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <LocaleProvider>
        <PosCartPanel
          layout="workstation"
          cart={cart}
          cartSubtotal={22500}
          cartDiscount={0}
          cartTotal={22500}
          draft={{ ...EMPTY_POS_DRAFT, saleType: 'credit', customerId: 'c1', customerName: 'Al-Madina Solar' }}
          activeBankCode="110201"
          bankAccounts={banks}
          allowPosCreditSales
          isNamedCustomer
          isOffline={false}
          creditLimit={500000}
          overrideCreditLimit={false}
          hasPendingRetry={state.hasPendingRetry}
          pendingRetryIsCredit={state.pendingRetryIsCredit ?? false}
          isBusy={state.isBusy}
          onCustomerChange={noop}
          onPatchDraft={noop}
          onOverrideCreditLimitChange={noop}
          onChangeQty={noop}
          onRemoveItem={noop}
          onCartEmptied={noop}
          onCheckout={noop}
        />
      </LocaleProvider>
    </QueryClientProvider>
  );
}

describe('Web POS pending retry visibility', () => {
  beforeAll(async () => {
    await changeAppLocale('en');
  });

  it('hides the retry banner during a normal fresh checkout and shows it only on ambiguous failure or reload recovery', () => {
    expect(shouldShowPosPendingRetry(null, false)).toBe(false);
    expect(shouldShowPosPendingRetry(null, true)).toBe(false);
    expect(shouldShowPosPendingRetry({ ambiguous: false }, true)).toBe(false);
    expect(shouldShowPosPendingRetry({}, true)).toBe(false);
    expect(shouldShowPosPendingRetry({ ambiguous: true }, false)).toBe(true);
    expect(shouldShowPosPendingRetry({ ambiguous: true }, true)).toBe(true);
    expect(shouldShowPosPendingRetry({ ambiguous: false }, false)).toBe(true);
    expect(shouldShowPosPendingRetry({}, false)).toBe(true);
  });

  it('locks inputs without showing the retry banner or Retry button while a normal credit sale is in-flight', () => {
    const html = renderCartPanel({ isBusy: true, hasPendingRetry: false });

    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('Retry Previous Sale');
    expect(html).toContain('<fieldset disabled=""');
  });

  it('shows the retry alert and Retry button when an ambiguous or recovered credit sale is pending', () => {
    const idleRetry = renderCartPanel({ isBusy: false, hasPendingRetry: true, pendingRetryIsCredit: true });
    const retrying = renderCartPanel({ isBusy: true, hasPendingRetry: true, pendingRetryIsCredit: true });

    expect(idleRetry).toContain('role="alert"');
    expect(idleRetry).toContain('Retry Previous Sale');
    expect(retrying).toContain('role="alert"');
  });
});
