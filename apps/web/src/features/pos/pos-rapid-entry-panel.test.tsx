import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '../../i18n';
import { normalizeRapidRate } from './pos-cart-lines';
import { PosRapidEntryRow } from './pos-rapid-entry-panel';

describe('PosRapidEntryRow rate normalization and exact minor math', () => {
  it('normalizes trailing and leading decimal dots and rejects empty or bare dots', () => {
    expect(normalizeRapidRate('1500.')).toBe('1500');
    expect(normalizeRapidRate('.50')).toBe('0.50');
    expect(normalizeRapidRate('1500.50')).toBe('1500.50');
    expect(normalizeRapidRate('  250.5 ')).toBe('250.5');
    expect(normalizeRapidRate('.')).toBeNull();
    expect(normalizeRapidRate('')).toBeNull();
    expect(normalizeRapidRate('abc')).toBeNull();
  });

  it('computes row totals from exact minor units without float drift', () => {
    const html = renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <table>
          <tbody>
            <PosRapidEntryRow
              index={0}
              returnToSearchOnTab
              currencyPrefix="PKR"
              canOverridePrice
              locked={false}
              item={{
                productId: 'p-1',
                name: 'Precision Cable',
                unitPrice: 100.1,
                unitPriceMinor: '10010',
                qty: 3,
              }}
              registerQtyRef={vi.fn()}
              onSetQty={vi.fn()}
              onSetCustomPrice={vi.fn()}
              onRemoveItem={vi.fn()}
              onFocusSearch={vi.fn()}
            />
          </tbody>
        </table>
      </I18nextProvider>
    );

    expect(html).toContain('PKR 300.30');
  });
});
