import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '../../i18n';
import { PurchasePaymentsTable } from './purchase-payments-table';

describe('PurchasePaymentsTable monetary visibility', () => {
  it('renders full-value titles and allows wrapping so large amounts cannot be clipped in fixed-width columns', () => {
    const qc = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <I18nextProvider i18n={i18n}>
          <PurchasePaymentsTable
            payments={[{
              id: 'vp-1',
              docType: 'VP',
              voucherNo: 'VP-9001',
              supplierId: 'sup-1',
              supplierName: 'Mega Supplier',
              paymentDate: '2026-12-13',
              paymentMode: 'bank_transfer',
              cashAmount: 12345678901234.56,
              whtAmount: 987654321.12,
              totalSettled: 12346666555555.68,
              unallocated: 0,
              status: 'posted',
              currencyCode: 'PKR',
            }]}
            supById={new Map()}
            currencyPrefix="PKR"
            today="2026-12-13"
            onOpenPdf={vi.fn()}
            onOpenVoid={vi.fn()}
          />
        </I18nextProvider>
      </QueryClientProvider>
    );

    expect(html).toContain('title="PKR 12,345,678,901,234.56"');
    expect(html).toContain('title="987,654,321.12"');
    expect(html).toContain('title="PKR 12,346,666,555,555.68"');
    expect(html).toContain('[overflow-wrap:anywhere]');
  });
});
