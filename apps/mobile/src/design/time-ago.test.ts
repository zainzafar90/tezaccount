import { describe, expect, it } from 'vitest';
import { formatClock, formatTimeAgo } from './time-ago';

describe('formatTimeAgo', () => {
  it('rounds down to the largest unit', () => {
    expect(formatTimeAgo(0, 30_000)).toBe('just now');
    expect(formatTimeAgo(0, 5 * 60_000)).toBe('5m ago');
    expect(formatTimeAgo(0, 3 * 3_600_000)).toBe('3h ago');
    expect(formatTimeAgo(0, 50 * 3_600_000)).toBe('2d ago');
    expect(formatTimeAgo(10, 0)).toBe('just now');
  });
});

describe('formatClock', () => {
  it('uses a 12-hour clock', () => {
    expect(formatClock(new Date(2026, 11, 15, 0, 5).getTime())).toBe('12:05 am');
    expect(formatClock(new Date(2026, 11, 15, 14, 30).getTime())).toBe('2:30 pm');
  });
});
