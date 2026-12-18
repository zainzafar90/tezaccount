import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { changeAppLocale, i18n } from '../../i18n';
import { BatchInvoiceDrawer } from './batch-invoice-drawer';

vi.mock('../../components/ui/sheet-dialog', () => ({
  SheetDialog: ({ isOpen, title, children }: { isOpen: boolean; title: string; children: React.ReactNode }) =>
    isOpen ? <div data-testid="sheet-dialog"><h2>{title}</h2>{children}</div> : null,
}));

describe('BatchInvoiceDrawer', () => {
  beforeAll(async () => {
    await changeAppLocale('en');
  });

  it('renders async customer and product comboboxes without requiring a full sales register payload', () => {
    const queryClient = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <BatchInvoiceDrawer isOpen onClose={vi.fn()} />
        </I18nextProvider>
      </QueryClientProvider>
    );

    expect(html).toContain('Batch Sales Invoices');
    expect(html.match(/role="combobox"/g)).toHaveLength(2);
    expect(html).not.toContain('<select');
  });
});
