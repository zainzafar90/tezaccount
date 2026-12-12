import { describe, expect, it } from 'vitest';
import {
  defaultMessagingPreferences, deliveryRoute, messagingPreferencesSchema, quoteMessageUsage, type MessageWallet,
} from '@tezaccount/shared';
import { messagePrice } from './messaging.queries';

const wallet: MessageWallet = {
  termsVersion: 1, balance: 5, postpaidUsed: 2, postpaidHeld: 3, held: 1, low: false, suggestedPack: null,
  expiring: [{ units: 3, expiresOn: '2026-10-11' }, { units: 2, expiresOn: '2026-12-31' }],
  terms: {
    planCode: 'enterprise_all_unlocked', currency: 'KWD', monthly: 10, rolloverMonths: 0,
    packages: [], postpaid: { monthlyLimit: 10, unitPriceMinor: '112' },
  },
};

describe('Local messaging preview', () => {
  it('checks routes and never treats private SMS as managed consumption', () => {
    const p = { ...defaultMessagingPreferences, preferred: 'managed', fallback: 'personal' } as const;

    expect(deliveryRoute(defaultMessagingPreferences, true)).toBeNull();
    expect(deliveryRoute(p, false)).toBe('managed');
    expect(deliveryRoute(p, true)).toBe('personal');
    expect(messagingPreferencesSchema.safeParse({ ...p, fallback: 'managed' }).success).toBe(false);
    expect(quoteMessageUsage(wallet, true, 100, 'personal')).toEqual({
      credits: 0, postpaid: 0, amountMinor: '0', deductions: [],
    });
  });

  it('uses oldest credits first, preserves unexpired packages and prices only covered overage', () => {
    const quote = quoteMessageUsage(wallet, true, 10, 'managed');

    expect(quote).toEqual({ credits: -5, postpaid: 5, amountMinor: '560', deductions: wallet.expiring });
    expect(messagePrice('KWD', '560')).toBe('KWD 0.560');
    expect(quoteMessageUsage(wallet, true, 11, 'managed')).toBeNull();
    expect(quoteMessageUsage(wallet, false, 6, 'managed')).toBeNull();
    expect(quoteMessageUsage(wallet, true, 1.5, 'managed')).toBeNull();
    expect(quoteMessageUsage({ ...wallet, terms: null }, false, 4, 'managed')?.deductions).toEqual([
      { units: 3, expiresOn: '2026-10-11' }, { units: 1, expiresOn: '2026-12-31' },
    ]);
  });
});
