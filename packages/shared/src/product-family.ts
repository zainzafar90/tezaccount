export const MAX_FAMILY_OPTIONS = 3;
export const MAX_FAMILY_VALUES_PER_OPTION = 50;
export const MAX_FAMILY_COMBINATIONS = 120;

export interface ProductFamilyOption {
  name: string;
  values: string[];
}

export type OptionValuesRecord = Record<string, string>;

export type FamilyResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type FamilyOptionEdit =
  | { action: 'rename_option'; fromName: string; toName: string }
  | { action: 'rename_value'; optionName: string; fromValue: string; toValue: string }
  | { action: 'add_option'; optionName: string; values: string[]; defaultValue: string }
  | { action: 'remove_option'; optionName: string };

function foldKey(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeFamilyOptions(raw: readonly ProductFamilyOption[]): FamilyResult<ProductFamilyOption[]> {
  if (raw.length < 1 || raw.length > MAX_FAMILY_OPTIONS) {
    return { ok: false, error: `A Product Family must have between 1 and ${MAX_FAMILY_OPTIONS} options` };
  }

  const seenOptions = new Set<string>();
  const normalized: ProductFamilyOption[] = [];

  for (const option of raw) {
    const name = option.name.trim();
    const folded = foldKey(name);

    if (!name || name.length > 60) {
      return { ok: false, error: 'Each Option name must be 1 to 60 characters' };
    }

    if (seenOptions.has(folded)) {
      return { ok: false, error: `Duplicate Option "${name}"` };
    }

    seenOptions.add(folded);

    const seenValues = new Set<string>();
    const values: string[] = [];

    for (const rawValue of option.values) {
      const value = rawValue.trim();
      const foldedValue = foldKey(value);

      if (!value || value.length > 60) {
        return { ok: false, error: `Option "${name}" values must be 1 to 60 characters` };
      }

      if (seenValues.has(foldedValue)) {
        return { ok: false, error: `Duplicate value "${value}" in Option "${name}"` };
      }

      seenValues.add(foldedValue);
      values.push(value);
    }

    if (values.length < 1 || values.length > MAX_FAMILY_VALUES_PER_OPTION) {
      return { ok: false, error: `Option "${name}" must have between 1 and ${MAX_FAMILY_VALUES_PER_OPTION} values` };
    }

    normalized.push({ name, values });
  }

  return { ok: true, value: normalized };
}

export function canonicalizeOptionValues(
  options: readonly ProductFamilyOption[],
  raw: Record<string, string>
): FamilyResult<OptionValuesRecord> {
  const entries = Object.entries(raw);

  if (entries.length !== options.length) {
    return { ok: false, error: 'Option values must supply every Option defined on the Product Family' };
  }

  const byFoldedKey = new Map<string, string>();

  for (const [k, v] of entries) {
    const folded = foldKey(k);

    if (byFoldedKey.has(folded)) {
      return { ok: false, error: `Duplicate Option key "${k}"` };
    }

    byFoldedKey.set(folded, v.trim());
  }

  const pairs: Array<[string, string]> = [];

  for (const option of options) {
    const rawVal = byFoldedKey.get(foldKey(option.name));

    if (!rawVal) {
      return { ok: false, error: `Missing value for Option "${option.name}"` };
    }

    const match = option.values.find((candidate) => foldKey(candidate) === foldKey(rawVal));

    if (!match) {
      return { ok: false, error: `Value "${rawVal}" is not defined for Option "${option.name}"` };
    }

    pairs.push([option.name, match]);
  }

  pairs.sort((a, b) => a[0].localeCompare(b[0]));

  return { ok: true, value: Object.fromEntries(pairs) };
}

export function optionValuesKey(values: OptionValuesRecord): string {
  const sorted = Object.entries(values).sort((a, b) => a[0].localeCompare(b[0]));

  return JSON.stringify(sorted);
}
