import { formatMinor, minorStringToBigInt, toMinor, type MinorUnits } from '@tezaccount/shared';

export function readMinor(major: number, minor?: string | null): MinorUnits {
  return minor == null ? toMinor(major) : minorStringToBigInt(minor);
}

export function formatRupees(minor: MinorUnits | string): string {
  const value = typeof minor === 'string' ? minorStringToBigInt(minor) : minor;

  return formatMinor(value, 'PKR');
}

export function formatMajorRupees(major: number): string {
  return formatRupees(toMinor(major));
}
