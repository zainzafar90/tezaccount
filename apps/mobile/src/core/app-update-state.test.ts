import { describe, expect, it } from 'vitest';
import { describeOtaUpdate, otaRestartWarning } from './app-update-state';

const base = {
  enabled: true,
  online: true,
  channel: 'production',
  isChecking: false,
  isDownloading: false,
  isUpdatePending: false,
  isRestarting: false,
  manualBusy: false,
};

describe('describeOtaUpdate', () => {
  it('hides the row when expo-updates is disabled', () => {
    expect(describeOtaUpdate({ ...base, enabled: false }).action).toBe('hidden');
  });

  it('offers Check when idle online and disables check when offline', () => {
    expect(describeOtaUpdate(base)).toEqual({
      action: 'check',
      title: 'App updates',
      detail: 'Channel: production',
      caption: 'Check',
      disabled: false,
    });

    expect(describeOtaUpdate({ ...base, online: false })).toMatchObject({
      action: 'check',
      detail: 'Connect to the internet to check',
      disabled: true,
    });
  });

  it('offers Restart as soon as an update is pending even offline', () => {
    expect(describeOtaUpdate({ ...base, online: false, isUpdatePending: true })).toEqual({
      action: 'restart',
      title: 'Update ready',
      detail: 'Restart to apply the latest update.',
      caption: 'Restart',
      disabled: false,
    });
  });

  it('shows busy states during checking, downloading, and restarting', () => {
    expect(describeOtaUpdate({ ...base, isChecking: true })).toMatchObject({ action: 'busy', disabled: true });
    expect(describeOtaUpdate({ ...base, manualBusy: true })).toMatchObject({ action: 'busy', disabled: true });
    expect(describeOtaUpdate({ ...base, isDownloading: true })).toMatchObject({
      action: 'busy',
      title: 'Downloading update…',
      disabled: true,
    });
    expect(describeOtaUpdate({ ...base, isRestarting: true, isUpdatePending: true })).toMatchObject({
      action: 'busy',
      title: 'Restarting app…',
      disabled: true,
    });
  });
});

describe('otaRestartWarning', () => {
  it('returns null when cart is empty and no credit sale is pending', () => {
    expect(otaRestartWarning({ cartCount: 0, hasPendingCredit: false })).toBeNull();
  });

  it('warns about cart items, pending credit sales, or both', () => {
    expect(otaRestartWarning({ cartCount: 2, hasPendingCredit: false })).toContain('POS cart');
    expect(otaRestartWarning({ cartCount: 0, hasPendingCredit: true })).toContain('credit sale');
    expect(otaRestartWarning({ cartCount: 2, hasPendingCredit: true })).toContain('pending credit sale');
  });
});
