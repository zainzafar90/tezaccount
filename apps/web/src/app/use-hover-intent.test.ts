import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHoverIntentController, HOVER_PREFETCH_DELAY_MS } from './use-hover-intent';

describe('hover intent prefetch controller', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('cancels casual sweeps across rows and only fires after the dwell delay', () => {
    const calls: string[] = [];
    const ctrl = createHoverIntentController<string>((id) => calls.push(id));
    const row1 = ctrl.handlers('row-1');
    const row2 = ctrl.handlers('row-2');

    row1.onMouseEnter();
    vi.advanceTimersByTime(HOVER_PREFETCH_DELAY_MS - 20);
    row1.onMouseLeave();
    vi.advanceTimersByTime(HOVER_PREFETCH_DELAY_MS);
    expect(calls).toEqual([]);

    row1.onMouseEnter();
    vi.advanceTimersByTime(50);
    row2.onMouseEnter();
    vi.advanceTimersByTime(HOVER_PREFETCH_DELAY_MS);
    expect(calls).toEqual(['row-2']);
  });

  it('cancels keyboard focus sweeps on blur and explicit teardown', () => {
    const calls: string[] = [];
    const ctrl = createHoverIntentController<string>((id) => calls.push(id));
    const item = ctrl.handlers('cust-9');

    item.onFocus();
    vi.advanceTimersByTime(60);
    item.onBlur();
    vi.advanceTimersByTime(HOVER_PREFETCH_DELAY_MS);
    expect(calls).toEqual([]);

    item.onFocus();
    vi.advanceTimersByTime(60);
    ctrl.cancel();
    vi.advanceTimersByTime(HOVER_PREFETCH_DELAY_MS);
    expect(calls).toEqual([]);
  });
});
