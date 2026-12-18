import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { changeAppLocale, i18n } from '../../i18n';
import { CreditOffsetDrawer } from './credit-offset-drawer';

const registerSpy = vi.fn((_params: unknown, _enabled: boolean) => ({
  data: {
    invoices: [{ id: 'inv-1', customerId: 'cust-1', invoiceNumber: 'SI-0042', balanceDue: 2500 }],
    totalInvoices: 1,
  },
  isPending: false,
  isFetching: false,
}));

vi.mock('./sales-register.queries', () => ({
  useSalesRegister: (params: unknown, enabled: boolean) => registerSpy(params, enabled),
  useOffsetSalesCreditMutation: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock('../../components/ui/sheet-dialog', () => ({
  SheetDialog: ({ isOpen, title, children }: { isOpen: boolean; title: string; children: React.ReactNode }) =>
    isOpen ? <div data-testid="sheet-dialog"><h2>{title}</h2>{children}</div> : null,
}));

describe('CreditOffsetDrawer', () => {
  beforeAll(async () => {
    await changeAppLocale('en');
  });

  it('uses a server-filtered paginated open-invoice query and renders a combobox', () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={i18n}>
          <CreditOffsetDrawer
            target={{
              creditId: 'sc-1',
              creditNumber: 'SC-0001',
              customerId: 'cust-1',
              customerName: 'Alpha Traders',
              availableCredit: 1000,
              defaultDate: '2026-12-18',
            }}
            currencyPrefix="PKR"
            onClose={vi.fn()}
          />
        </I18nextProvider>
      </QueryClientProvider>
    );

    expect(registerSpy).toHaveBeenCalledWith(
      { customerId: 'cust-1', docType: 'SI', statusFilter: 'open', slim: true, limit: 50, q: undefined },
      true
    );
    expect(html).toContain('role="combobox"');
    expect(html).not.toContain('<select');
  });
});
