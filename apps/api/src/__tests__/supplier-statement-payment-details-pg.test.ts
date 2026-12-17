import { describe, expect, it } from 'vitest';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { getPurchasesOverview } from '../modules/purchases/purchases.query.js';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Supplier multi-select, payment metadata, and enriched ledger/reports', () => {
  it('filters purchases by multiple suppliers and returns rich supplier payment and ledger details', async () => {
    const f = await shop();
    const post = async <T>(path: string, data: object): Promise<T> => {
      const res = await f.request(path, data);

      expect(res.status, await res.clone().text()).toBe(201);

      return await res.json() as T;
    };

    const { businessUnit: unitB } = await post<{ businessUnit: { id: string; name: string } }>('masters/business-units', {
      name: 'Batteries', code: 'BAT', priorityRank: 2, colorHex: '#2563EB',
    });
    const { supplier: supB } = await post<{ supplier: { id: string } }>('masters/suppliers', {
      accountNumber: 'SUP2', businessName: 'Second Vendor', termDays: 30,
    });
    const { product: prodB } = await post<{ product: { id: string } }>('masters/products', {
      code: 'BAT-1', name: 'Lithium Battery', salePriceMajor: '1500', purchaseCostMajor: '600', defaultBusinessUnitId: unitB.id,
    });

    await post('accounting/journals', {
      entryDate: today, memo: 'Bank seed',
      lines: [
        { accountCode: NOMINAL_CODES.CURRENT_BANK, debitMajor: '20000' },
        { accountCode: NOMINAL_CODES.OWNER_CAPITAL, creditMajor: '20000' },
      ],
    });

    const { bill: billA } = await post<{ bill: { id: string; billNumber: string } }>('purchases/bills', {
      supplierId: f.supplierId, billDate: today, notes: 'Multi-unit stock',
      lines: [
        { productId: f.line.productId, qty: 2, unitCostMajor: '300', taxRatePct: 0 },
        { productId: prodB.id, qty: 1, unitCostMajor: '400', taxRatePct: 0 },
      ],
      expenseLines: [{ accountCode: NOMINAL_CODES.OPERATING_EXPENSE, description: 'Port Freight', amountMajor: '100', taxRatePct: 0 }],
    });

    await post('purchases/bills', {
      supplierId: supB.id, billDate: today,
      lines: [{ productId: prodB.id, qty: 1, unitCostMajor: '500', taxRatePct: 0 }],
    });

    const { payment } = await post<{ payment: { id: string; voucherNo: string } }>('purchases/payments', {
      supplierId: f.supplierId, billId: billA.id, paymentDate: today,
      amountMajor: '500', whtMajor: '50', paymentMode: 'bank_transfer',
      bankAccountCode: NOMINAL_CODES.CURRENT_BANK, allocationMode: 'pro_rata', notes: 'Partial bank IBFT',
    });

    const multiRes = await f.request(`purchases/overview?tab=bills&slim=1&registerOnly=1&limit=50&supplierIds=${f.supplierId},${supB.id}`);

    expect(multiRes.status).toBe(200);
    const multiBills = await multiRes.json() as { totalBills: number; bills: Array<{ supplierId: string }> };

    expect(multiBills.totalBills).toBeGreaterThanOrEqual(2);
    expect(new Set(multiBills.bills.map((b) => b.supplierId))).toEqual(new Set([f.supplierId, supB.id]));
    expect((await f.request('purchases/overview?tab=bills&supplierIds=not-a-uuid')).status).toBe(400);

    const payRes = await f.request(`purchases/overview?tab=payments&slim=1&registerOnly=1&limit=50&supplierIds=${f.supplierId}`);

    expect(payRes.status).toBe(200);
    const payBody = await payRes.json() as {
      payments: Array<{
        voucherNo: string; bankName: string; paymentMode: string;
        allocatedBills: string[]; divisions: string[];
        allocations: Array<{ billNumber: string; unitName: string; allocated: number }>;
      }>;
    };
    const row = payBody.payments.find((p) => p.voucherNo === payment.voucherNo);

    expect(row).toBeDefined();
    expect(row?.bankName).toContain(NOMINAL_CODES.CURRENT_BANK);
    expect(row?.paymentMode).toBe('bank_transfer');
    expect(row?.allocatedBills).toEqual([billA.billNumber]);
    expect(row?.divisions.length).toBe(2);
    expect(row?.allocations.reduce((sum, a) => sum + a.allocated, 0)).toBeCloseTo(550, 2);

    const hidden = await getPurchasesOverview(db, f.orgId, { actorRole: 'owner', hideCostAndMargin: true }, {
      tab: 'payments', registerOnly: true, slim: true, limit: 10, supplierIds: [f.supplierId],
    });
    const hiddenRow = hidden.payments.find((p) => p.voucherNo === payment.voucherNo);

    expect(hiddenRow?.allocatedBills).toEqual([billA.billNumber]);
    expect(hiddenRow?.allocations.every((a) => a.allocated === 0)).toBe(true);

    const stmtRes = await f.request(`purchases/suppliers/${f.supplierId}/statement?detailed=1&fromDate=${today}&toDate=${today}`);

    expect(stmtRes.status).toBe(200);
    const stmt = await stmtRes.json() as {
      detailed: boolean;
      openByUnit: Array<{ unitName: string; remaining: number }>;
      rows: Array<{
        voucherNo: string; docType: string;
        items?: Array<{ productName: string; lineTotal: number }>;
        paymentDetail?: {
          paymentMode: string; bankCode: string; bankName: string; cashAmount: number;
          whtAmount: number; whtAmountMinor: string; allocations: Array<{ billNumber: string; unitName: string; allocated: number }>;
        };
      }>;
    };

    expect(stmt.detailed).toBe(true);
    const billStmtRow = stmt.rows.find((r) => r.voucherNo === billA.billNumber);
    const payStmtRow = stmt.rows.find((r) => r.voucherNo === payment.voucherNo);

    expect(billStmtRow?.items?.some((item) => item.productName === 'Port Freight' && item.lineTotal === 100)).toBe(true);
    expect(billStmtRow?.items?.some((item) => item.productName === 'Lithium Battery' && item.lineTotal === 400)).toBe(true);
    expect(payStmtRow?.paymentDetail).toMatchObject({
      paymentMode: 'bank_transfer', bankCode: NOMINAL_CODES.CURRENT_BANK, cashAmount: 500, whtAmount: 50, whtAmountMinor: '5000',
    });
    expect(payStmtRow?.paymentDetail?.allocations).toHaveLength(2);

    const payDetailRes = await f.request(`purchases/payments/${payment.id}/detail`);

    expect(payDetailRes.status).toBe(200);
    const payDetail = await payDetailRes.json() as {
      payment: { status?: string; allocationMode?: string };
      allocations: Array<{ billId?: string; billNumber: string }>;
    };

    expect(payDetail.payment).toMatchObject({ status: 'posted', allocationMode: 'pro_rata' });
    expect(payDetail.allocations.every((a) => a.billId === billA.id)).toBe(true);

    const pdfRes = await f.request(`purchases/suppliers/${f.supplierId}/statement/pdf?detailed=1&fromDate=${today}&toDate=${today}`);

    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toContain('application/pdf');

    const runReport = async (presetName: string) => {
      const res = await f.request('reports/run', { engineId: 'party_statements', presetName, partyId: f.supplierId, fromDate: today });

      expect(res.status, await res.clone().text()).toBe(200);

      return (await res.json() as { report: ReportExecutionResult }).report;
    };
    const summaryRpt = await runReport('supplier_statement');
    const detailRpt = await runReport('supplier_statement_detail');
    const summaryPay = summaryRpt.rows.find((r) => r.number === payment.voucherNo);
    const detailPays = detailRpt.rows.filter((r) => r.number === payment.voucherNo);

    expect(summaryPay).toMatchObject({
      paymentMode: 'Bank Transfer', wht: 50, documents: billA.billNumber,
    });
    expect(String(summaryPay?.bankAccount ?? '')).toContain(NOMINAL_CODES.CURRENT_BANK);
    expect(String(summaryPay?.divisions ?? '')).toContain('Batteries');
    expect(detailPays).toHaveLength(2);
    expect(detailPays[0]?.debit).toBe(550);
    expect(detailPays[1]?.debit).toBeNull();
    expect(detailPays.map((r) => r.code)).toEqual([billA.billNumber, billA.billNumber]);
    expect(detailRpt.totals.grandTotal).toBe(summaryRpt.totals.grandTotal);
  });
});
