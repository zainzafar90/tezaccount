import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { changeAppLocale } from '../../i18n';
import { SupplierStatementTable } from './supplier-statement-table';

describe('SupplierStatementTable details and totals', () => {
  beforeAll(async () => {
    await changeAppLocale('en');
  });

  it('renders bill line items, supplier payment account/mode/WHT/division allocations, and period totals', () => {
    const html = renderToStaticMarkup(
      <SupplierStatementTable
        fromDate="2026-12-01"
        broughtForward={1000}
        totalDebit={1000}
        totalCredit={2500}
        closingBalance={2500}
        hasData
        isPending={false}
        currencyPrefix="PKR"
        rows={[
          {
            date: '2026-12-02',
            docType: 'VI',
            details: 'Supplier Bill',
            voucherNo: 'VI-2026-0001',
            reference: 'REF-1',
            debit: 0,
            credit: 2500,
            balance: 3500,
            items: [
              { kind: 'bill_line', productCode: 'PNL-1', productName: 'Solar Panel 550W', qty: 2, lineTotal: 2000, lineTotalMinor: '200000' },
              { kind: 'bill_line', productCode: '6100', productName: 'Freight', qty: null, lineTotal: 500, lineTotalMinor: '50000' },
            ],
          },
          {
            date: '2026-12-05',
            docType: 'VPW',
            details: 'Supplier Payment (incl. WHT)',
            voucherNo: 'VPW-2026-0001',
            reference: 'IBFT-99',
            notes: 'Paid via Asad',
            debit: 1000,
            credit: 0,
            balance: 2500,
            paymentDetail: {
              paymentMode: 'bank_transfer',
              bankCode: '1102',
              bankName: 'Main Bank',
              allocationMode: 'pro_rata',
              currencyCode: 'PKR',
              exchangeRate: 1,
              cashAmount: 955,
              cashAmountTxn: 955,
              whtAmount: 45,
              whtAmountMinor: '4500',
              totalSettled: 1000,
              unallocated: 50,
              unallocatedMinor: '5000',
              realizedFxGainLoss: 0,
              allocations: [
                { billNumber: 'VI-2026-0001', unitName: 'Panels', allocated: 600, allocatedMinor: '60000' },
                { billNumber: 'VI-2026-0001', unitName: 'Batteries', allocated: 350, allocatedMinor: '35000' },
              ],
            },
          },
        ]}
      />
    );

    expect(html).toContain('Solar Panel 550W');
    expect(html).toContain('Qty 2 · 2,000.00');
    expect(html).toContain('Freight');
    expect(html).toContain('1102 · Main Bank');
    expect(html).toContain('Cash 955.00 + WHT 45.00');
    expect(html).toContain('VI-2026-0001');
    expect(html).toContain('Proportional');
    expect(html).toContain('Panels');
    expect(html).toContain('Batteries');
    expect(html).toContain('Advance');
    expect(html).toContain('Period Totals');
    expect(html).toContain('PKR 2,500.00');
  });
});
