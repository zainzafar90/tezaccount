import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '../../i18n';
import type { PurchaseRegisterColumns } from './purchase-payments-table';
import { PurchasePaymentsTable } from './purchase-payments-table';

function makeColumns(hiddenKeys: string[] = []): PurchaseRegisterColumns {
  const hidden = new Set(hiddenKeys);

  return {
    editor: <div />,
    keys: ['voucherNo', 'supplier', 'date', 'paymentMode', 'bills', 'cashAmount', 'wht', 'totalSettled'].filter((k) => !hidden.has(k)),
    label: () => undefined,
    hidden: (key: string) => hidden.has(key),
    span: 9 - hidden.size,
    wrap: '',
    style: undefined,
    widths: false,
    headers: [],
  };
}

describe('PurchasePaymentsTable monetary visibility', () => {
  it('renders full-value titles and allows wrapping so large amounts cannot be clipped in fixed-width columns', () => {
    const qc = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <I18nextProvider i18n={i18n}>
          <PurchasePaymentsTable
            columns={makeColumns()}
            payments={[{
              id: 'vp-1',
              docType: 'VP',
              voucherNo: 'VP-9001',
              supplierId: 'sup-1',
              supplierName: 'Mega Supplier',
              paymentDate: '2026-12-13',
              bankName: '1102 · Main Bank',
              paymentMode: 'bank_transfer',
              allocatedBills: ['VI-2026-0001'],
              divisions: ['Panels', 'Batteries'],
              allocations: [
                { billNumber: 'VI-2026-0001', unitName: 'Panels', allocated: 600 },
                { billNumber: 'VI-2026-0001', unitName: 'Batteries', allocated: 400 },
              ],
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
    expect(html).toContain('1102 · Main Bank');
    expect(html).toContain('VI-2026-0001');
    expect(html).toContain('Panels, Batteries');
    expect(html).toContain('[overflow-wrap:anywhere]');
  });

  it('keeps voided payments distinguishable from posted payments even when the voucher column is hidden and voiding is disabled', () => {
    const qc = new QueryClient();
    const base = {
      docType: 'VP',
      voucherNo: 'VP-100',
      supplierId: 'sup-1',
      supplierName: 'Alpha Vendor',
      paymentDate: '2026-12-13',
      paymentMode: 'cash',
      cashAmount: 500,
      whtAmount: 0,
      totalSettled: 500,
      unallocated: 0,
      currencyCode: 'PKR',
    };
    const renderRow = (status: 'posted' | 'voided') => renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <I18nextProvider i18n={i18n}>
          <PurchasePaymentsTable
            columns={makeColumns(['voucherNo'])}
            payments={[{ ...base, id: status, status }]}
            supById={new Map()}
            currencyPrefix="PKR"
            today="2026-12-13"
            canVoid={false}
            onOpenPdf={vi.fn()}
            onOpenVoid={vi.fn()}
          />
        </I18nextProvider>
      </QueryClientProvider>
    );
    const postedHtml = renderRow('posted');
    const voidedHtml = renderRow('voided');
    const visibleActions = (html: string) => html.slice(html.lastIndexOf('<td'));

    expect(postedHtml).not.toContain('data-voided="true"');
    expect(voidedHtml).toContain('data-voided="true"');
    expect(voidedHtml).toContain('line-through');
    expect(visibleActions(postedHtml)).not.toContain('Voided');
    expect(visibleActions(voidedHtml)).toContain('Voided');
  });
});
