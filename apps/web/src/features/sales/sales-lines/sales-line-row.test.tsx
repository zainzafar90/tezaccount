import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '../../../i18n';
import { createEmptySalesLine } from './sales-line-draft.reducer';
import { SalesLineRow } from './sales-line-row';

describe('SalesLineRow out-of-range quantity validation', () => {
  it('renders an inline validation alert for pasted 14-digit quantities without crashing', () => {
    const qc = new QueryClient();
    const hugeLine = { ...createEmptySalesLine('huge'), productId: 'p1', qty: '95000000000001', unitPrice: '100' };
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <I18nextProvider i18n={i18n}>
          <table>
            <tbody>
              <SalesLineRow
                index={0} isLastRow kind="quotation" line={hugeLine} businessUnits={[]} currencyPrefix="PKR"
                showAdvancedCols={false} warnOnOversale={false} canViewCost={false} canRemove={false}
                onSelectProduct={vi.fn()} onUpdateLine={vi.fn()} onRemoveLine={vi.fn()}
              />
            </tbody>
          </table>
        </I18nextProvider>
      </QueryClientProvider>
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-invalid="true"');
  });
});
