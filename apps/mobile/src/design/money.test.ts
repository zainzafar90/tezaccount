import { describe, expect, it } from 'vitest';
import { formatMajorRupees, formatRupees, readMinor } from './money';

it('prefers exact signed minor units and converts major units only as a fallback', () => {
  expect(readMinor(1, '-9007199254740993')).toBe(-9007199254740993n);
  expect(readMinor(50, '0')).toBe(0n);
  expect(readMinor(-50.29)).toBe(-5029n);
  expect(readMinor(1.01, null)).toBe(101n);
  expect(() => readMinor(0, '1.1')).toThrow();
});

describe('formatRupees', () => {
  it('matches the web PKR format with paisa and grouped thousands', () => {
    expect(formatRupees(125_000n)).toBe('PKR 1,250.00');
    expect(formatRupees('24800000')).toBe('PKR 248,000.00');
    expect(formatRupees(125_050n)).toBe('PKR 1,250.50');
  });

  it('handles negatives', () => {
    expect(formatRupees(-4_200_000n)).toBe('PKR -42,000.00');
  });

  it('formats major-unit numbers from the khata API exactly', () => {
    expect(formatMajorRupees(18500)).toBe('PKR 18,500.00');
    expect(formatMajorRupees(0.1 + 0.2)).toBe('PKR 0.30');
  });
});
