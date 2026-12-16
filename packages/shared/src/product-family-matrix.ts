import {
  MAX_FAMILY_COMBINATIONS,
  optionValuesKey,
  type OptionValuesRecord,
  type ProductFamilyOption,
} from './product-family.js';

export interface OptionMatrixPreview {
  combinations: OptionValuesRecord[];
  totalCount: number;
  exceedsLimit: boolean;
}

function slugSegment(raw: string, maxLen: number): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned.slice(0, maxLen);
}

function shortHash(input: string): string {
  let hash = 2166136261;

  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

export function buildOptionMatrix(options: readonly ProductFamilyOption[]): OptionMatrixPreview {
  if (options.length === 0 || options.some((opt) => opt.values.length === 0)) {
    return { combinations: [], totalCount: 0, exceedsLimit: false };
  }

  let totalCount = 1;

  for (const opt of options) {
    totalCount *= opt.values.length;
  }

  if (totalCount > MAX_FAMILY_COMBINATIONS) {
    return { combinations: [], totalCount, exceedsLimit: true };
  }

  let acc: Array<Array<[string, string]>> = [[]];

  for (const opt of options) {
    const next: Array<Array<[string, string]>> = [];

    for (const prefix of acc) {
      for (const val of opt.values) {
        next.push([...prefix, [opt.name, val]]);
      }
    }

    acc = next;
  }

  const combinations = acc.map((pairs) => {
    const sorted = [...pairs].sort((a, b) => a[0].localeCompare(b[0]));

    return Object.fromEntries(sorted);
  });

  return { combinations, totalCount, exceedsLimit: false };
}

export function buildFamilyCodePrefix(familyName: string): string {
  const base = slugSegment(familyName, 24);

  return base || 'FAM';
}

export function buildMemberCode(
  prefix: string,
  options: readonly ProductFamilyOption[],
  values: OptionValuesRecord
): string {
  const root = slugSegment(prefix, 24) || 'FAM';
  const suffixParts = options.map((opt) => slugSegment(values[opt.name] ?? '', 16) || 'OPT');
  const candidate = [root, ...suffixParts].join('-');

  if (candidate.length <= 64) {
    return candidate;
  }

  const digest = shortHash(`${root}|${optionValuesKey(values)}`);

  return `${candidate.slice(0, 57).replace(/-+$/, '')}-${digest}`;
}

export function buildMemberName(
  familyName: string,
  options: readonly ProductFamilyOption[],
  values: OptionValuesRecord
): string {
  const label = options.map((opt) => values[opt.name] ?? '').filter(Boolean).join(' / ');
  const combined = label ? `${familyName.trim()} — ${label}` : familyName.trim();

  return combined.slice(0, 255);
}
