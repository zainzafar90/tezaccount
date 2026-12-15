import { formatMinor, minorStringToBigInt, toMinor, type MinorUnits } from '@tezaccount/shared';

export function formatRupees(minor: MinorUnits | string): string {
  const value = typeof minor === 'string' ? minorStringToBigInt(minor) : minor;
  const formatted = formatMinor(value, 'Rs');

  return formatted.endsWith('.00') ? formatted.slice(0, -3) : formatted;
}

export function formatMajorRupees(major: number): string {
  return formatRupees(toMinor(major));
}
