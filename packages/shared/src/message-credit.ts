import { minorStringToBigInt } from './money.js';
import type { MessageChannel, MessageRoute, MessageWallet, MessagingPreferences } from './messaging.js';

export function deliveryRoute(preferences: MessagingPreferences, primaryUnavailable: boolean) {
  if (!preferences.preferred) {
    return null;
  }

  return primaryUnavailable ? preferences.fallback : preferences.preferred;
}

export function deliveryChannel(route: MessageRoute): MessageChannel {
  return route === 'whatsapp' ? 'whatsapp' : 'sms';
}

export function quoteMessageUsage(wallet: MessageWallet, postpaidEnabled: boolean, units: number, route: MessageRoute) {
  if (!Number.isSafeInteger(units) || units < 1 || units > 100_000_000) {
    return null;
  }

  const deductions: MessageWallet['expiring'] = [];

  if (route === 'personal') {
    return { credits: 0, deductions, postpaid: 0, amountMinor: '0' };
  }

  let remainder = units;

  for (const bucket of wallet.expiring) {
    const debit = Math.min(bucket.units, remainder);

    if (debit) {
      deductions.push({ expiresOn: bucket.expiresOn, units: debit });
      remainder -= debit;
    }

    if (!remainder) {
      break;
    }
  }

  const terms = wallet.terms?.postpaid;

  if (remainder > 0 && (!postpaidEnabled || !terms || wallet.postpaidUsed + wallet.postpaidHeld + remainder > terms.monthlyLimit)) {
    return null;
  }

  const price = minorStringToBigInt(terms?.unitPriceMinor ?? '0');

  return {
    credits: remainder - units, deductions, postpaid: remainder, amountMinor: (price * BigInt(remainder)).toString(),
  };
}
