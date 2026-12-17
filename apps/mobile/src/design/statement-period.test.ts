import { describe, expect, it } from 'vitest';
import { formatMajorMoney } from './money';
import { statementDateRange, statementQueryParams } from './statement-period';

describe('statement period ranges and query params', () => {
  it('computes this month, last month across year boundary, and all time', () => {
    const jan = new Date(2026, 0, 15);

    expect(statementDateRange('This month', jan)).toEqual({ fromDate: '2026-01-01', toDate: '2026-01-31' });
    expect(statementDateRange('Last month', jan)).toEqual({ fromDate: '2025-12-01', toDate: '2025-12-31' });
    expect(statementDateRange('All time', jan)).toEqual({});
  });

  it('builds statement query strings cleanly', () => {
    expect(statementQueryParams({ fromDate: '2026-12-01', toDate: '2026-12-31' }, true))
      .toBe('?fromDate=2026-12-01&toDate=2026-12-31&detailed=1');
    expect(statementQueryParams({}, false)).toBe('');
  });

  it('formats multi-currency amounts with canonical minor digits', () => {
    expect(formatMajorMoney(1250.5, 'USD')).toBe('USD 1,250.50');
    expect(formatMajorMoney(5000, 'PKR')).toBe('PKR 5,000.00');
  });
});
