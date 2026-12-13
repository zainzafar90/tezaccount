import { describe, expect, it } from 'vitest';
import { reportColumnStyle, reportColumnWidth, reportTextWidth } from './report-column-widths';

describe('reportColumnWidth', () => {
  it('fits the longest value across every row so sorting never shifts columns', () => {
    const values = ['Cash', 'Al-Madina Repair Lab', 'Bank'];
    const width = reportColumnWidth({ header: 'Customer', numeric: false, values });

    expect(width).toBe(Math.ceil(reportTextWidth('Al-Madina Repair Lab')));
    expect(reportColumnWidth({ header: 'Customer', numeric: false, values: [...values].reverse() })).toBe(width);
  });

  it('weights narrow, lowercase and capital glyphs differently', () => {
    expect(reportTextWidth('il')).toBeLessThan(reportTextWidth('ab'));
    expect(reportTextWidth('ab')).toBeLessThan(reportTextWidth('AB'));
    expect(reportTextWidth('2026-12-12')).toBeCloseTo(9.3);
  });

  it('keeps the header and its sort icon on one line', () => {
    const width = reportColumnWidth({ header: 'Open Balance', numeric: true, values: ['12000'] });

    expect(width).toBeGreaterThanOrEqual(reportTextWidth('Open Balance') + 2.5);
  });

  it('caps long text so it truncates instead of stretching the table', () => {
    expect(reportColumnWidth({ header: 'Description', numeric: false, values: ['SAMPLE'.repeat(55)] })).toBe(40);
    expect(reportColumnWidth({ header: 'Amount', numeric: true, values: ['9'.repeat(40)] })).toBe(24);
  });

  it('never collapses below the minimum width', () => {
    expect(reportColumnWidth({ header: '', numeric: true, values: [] })).toBe(4);
  });

  it('adds the wider edge padding only to the first and last columns', () => {
    expect(reportColumnStyle(12, false)).toEqual({ width: 'calc(12ch + 2rem)' });
    expect(reportColumnStyle(12, true)).toEqual({ width: 'calc(12ch + 2.5rem)' });
  });
});
