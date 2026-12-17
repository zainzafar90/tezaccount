import { CURRENCY_BY_CODE, formatMinor, minorStringToBigInt, toMinor, type MinorUnits } from '@tezaccount/shared';

export function currencyDigits(currency = 'PKR'): number {
  return CURRENCY_BY_CODE.get(currency.toUpperCase())?.minorDigits ?? 2;
}

export function readMinor(major: number, minor?: string | null, scale = 2): MinorUnits {
  return minor == null ? toMinor(major, scale) : minorStringToBigInt(minor);
}

export function formatMoney(minor: MinorUnits | string, currency = 'PKR'): string {
  const code = currency.toUpperCase();
  const value = typeof minor === 'string' ? minorStringToBigInt(minor) : minor;

  return formatMinor(value, code, currencyDigits(code));
}

export function formatMajorMoney(major: number, currency = 'PKR'): string {
  const code = currency.toUpperCase();

  return formatMoney(toMinor(major, currencyDigits(code)), code);
}

export function formatRupees(minor: MinorUnits | string): string {
  return formatMoney(minor, 'PKR');
}

export function formatMajorRupees(major: number): string {
  return formatMajorMoney(major, 'PKR');
}
