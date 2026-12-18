import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '../../i18n';
import type { SearchProductHit } from '../masters/masters-search.api';
import { PosCatalogGrid } from './pos-catalog-grid';

const SAMPLE_PRODUCTS: SearchProductHit[] = [
  {
    id: 'prod-1',
    code: '1020',
    sku: '1020',
    name: 'Audionic Airbuds S680 Pro',
    productType: 'stock',
    categoryId: null,
    defaultBusinessUnitId: null,
    salePrice: 3800,
    purchaseCost: 0,
    lowStockThreshold: 2,
    stockOnHand: 1,
    lots: [],
    status: 'active',
  },
  {
    id: 'prod-2',
    code: '1025',
    sku: '1025',
    name: 'DANY Airbuds 100',
    productType: 'stock',
    categoryId: null,
    defaultBusinessUnitId: null,
    salePrice: 2800,
    purchaseCost: 0,
    lowStockThreshold: 2,
    stockOnHand: 1,
    lots: [],
    status: 'active',
  },
];

describe('PosCatalogGrid zero-jerk layout', () => {
  it('renders cart qty badge absolutely on card corner with fixed-width action icon', () => {
    const html = renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <PosCatalogGrid
          catalog={SAMPLE_PRODUCTS}
          cartQtyById={new Map([['prod-2', 2]])}
          currencyPrefix="PKR"
          onAdd={vi.fn()}
        />
      </I18nextProvider>
    );

    expect(html).toContain('data-pos-qty-badge="prod-2"');
    expect(html).toContain('absolute -top-2 -end-2');
    expect(html).toContain('×2');
    expect(html).not.toContain('data-pos-qty-badge="prod-1"');
    expect(html).not.toContain('transition-all');
    expect(html).not.toContain('title="Audionic Airbuds S680 Pro"');
    expect(html).toContain('data-pos-tooltip="prod-1"');
    expect(html).toContain('group-hover:visible group-hover:opacity-100');
    expect(html).toContain('size-6 shrink-0');
  });

  it('renders zero-stock products visibly as disabled out-of-stock cards while keeping services enabled', () => {
    const base = SAMPLE_PRODUCTS[0];

    if (!base) {
      throw new Error('Expected sample product');
    }

    const outOfStock: SearchProductHit = { ...base, id: 'prod-oos', code: 'OOS-1', name: 'Charging Flex P30', stockOnHand: 0 };
    const service: SearchProductHit = { ...base, id: 'prod-srv', code: 'SRV-1', name: 'Screen Install', productType: 'service', stockOnHand: 0 };
    const html = renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <PosCatalogGrid catalog={[outOfStock, service]} cartQtyById={new Map()} currencyPrefix="PKR" onAdd={vi.fn()} />
      </I18nextProvider>
    );

    expect(html).toContain('data-pos-product-id="prod-oos"');
    expect(html).toContain('data-pos-out-of-stock="1"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('Out of stock');
    expect(html).toContain('data-pos-product-id="prod-srv"');
    expect(html).toContain('data-pos-out-of-stock="0"');
    expect(html).toContain('Service');
  });
});
