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

  it('compares payment currency against the organization baseCurrency instead of hardcoding PKR', () => {
    const usdHtml = renderToStaticMarkup(
      <SupplierStatementTable
        fromDate="2026-12-01" broughtForward={0} totalDebit={500} totalCredit={0} closingBalance={-500}
        hasData isPending={false} currencyPrefix="USD" baseCurrency="USD"
        rows={[{
          date: '2026-12-05', docType: 'VP', details: 'Supplier Payment', voucherNo: 'VP-1', reference: '',
          debit: 500, credit: 0, balance: -500,
          paymentDetail: {
            paymentMode: 'bank_transfer', bankCode: '1102', bankName: 'USD Bank', allocationMode: 'pro_rata',
            currencyCode: 'USD', exchangeRate: 1, cashAmount: 500, cashAmountTxn: 500,
            whtAmount: 0, whtAmountMinor: '0', totalSettled: 500, unallocated: 0, unallocatedMinor: '0',
            realizedFxGainLoss: 0, allocations: [],
          },
        }]}
      />
    );
    const eurHtml = renderToStaticMarkup(
      <SupplierStatementTable
        fromDate="2026-12-01" broughtForward={0} totalDebit={550} totalCredit={0} closingBalance={-550}
        hasData isPending={false} currencyPrefix="USD" baseCurrency="USD"
        rows={[{
          date: '2026-12-05', docType: 'VP', details: 'Supplier Payment', voucherNo: 'VP-2', reference: '',
          debit: 550, credit: 0, balance: -550,
          paymentDetail: {
            paymentMode: 'bank_transfer', bankCode: '1102', bankName: 'USD Bank', allocationMode: 'pro_rata',
            currencyCode: 'EUR', exchangeRate: 1.1, cashAmount: 550, cashAmountTxn: 500,
            whtAmount: 0, whtAmountMinor: '0', totalSettled: 550, unallocated: 0, unallocatedMinor: '0',
            realizedFxGainLoss: 0, allocations: [],
          },
        }]}
      />
    );

    expect(usdHtml).not.toContain('@ 1');
    expect(eurHtml).toContain('EUR 500.00');
    expect(eurHtml).toContain('@ 1.1');
  });
});
