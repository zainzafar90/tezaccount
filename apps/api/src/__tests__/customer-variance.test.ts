import { describe, expect, it } from 'vitest';
import { exportReportSchema, reportFilters, runReportSchema } from '@tezaccount/shared';
import { changePercent } from '../modules/reports/customer-variance-columns.js';

const engineId = 'receivables_aging';

describe('Customer variance calculations and contracts', () => {
  it('rounds percentages half up after division, including negative and credit-opening changes', () => {
    expect(changePercent(12345n, 0n)).toBeNull();
    expect(changePercent(1n, 32n)).toBe(3.13);
    expect(changePercent(-1n, 32n)).toBe(-3.13);
    expect(changePercent(1n, -32n)).toBe(3.13);
    expect(changePercent(0n, 32n)).toBe(0);
    expect(changePercent(51_000_000_000_000_001n, 68_000_000_000_000_000n)).toBe(75);
  });

  it('keeps the three Customer presets and their exports aligned', () => {
    for (const presetName of ['customers_variance', 'customers_variance_period', 'customers_variance_recovery']) {
      const input = {
        engineId, presetName, salespersonId: crypto.randomUUID(), branchId: crypto.randomUUID(),
        customerIds: [crypto.randomUUID()], varianceDetail: true, zeroOutstanding: true, excludeZero: true,
      };

      expect(reportFilters(engineId, presetName)).toMatchObject({ party: 'customer', fieldSource: 'customers', workforce: true });
      expect(runReportSchema.safeParse({ ...input, laterPayments: true }).success).toBe(presetName.endsWith('_recovery'));
      expect(exportReportSchema.safeParse({ ...input, format: 'pdf' }).success).toBe(true);
      expect(exportReportSchema.safeParse({ ...input, format: 'xlsx' }).success).toBe(true);
      expect(runReportSchema.safeParse({ ...input, presetName: 'receipts_by_creation' }).success).toBe(false);
    }
  });
});
