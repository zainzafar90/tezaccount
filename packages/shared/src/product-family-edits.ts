import {
  canonicalizeOptionValues,
  normalizeFamilyOptions,
  optionValuesKey,
  type FamilyOptionEdit,
  type FamilyResult,
  type OptionValuesRecord,
  type ProductFamilyOption,
} from './product-family.js';

export interface MemberOptionPair {
  id: string;
  optionValues: OptionValuesRecord;
}

export interface FamilyOptionEditResult {
  options: ProductFamilyOption[];
  members: MemberOptionPair[];
}

function foldKey(raw: string): string {
  return raw.trim().toLowerCase();
}

function sortRecord(raw: OptionValuesRecord): OptionValuesRecord {
  const pairs = Object.entries(raw).sort((a, b) => a[0].localeCompare(b[0]));

  return Object.fromEntries(pairs);
}

function ensureNoMemberCollisions(members: readonly MemberOptionPair[]): FamilyResult<true> {
  const seen = new Set<string>();

  for (const member of members) {
    const key = optionValuesKey(member.optionValues);

    if (seen.has(key)) {
      return { ok: false, error: 'Removing this Option would create duplicate Option Value combinations across Products' };
    }

    seen.add(key);
  }

  return { ok: true, value: true };
}

export function applyFamilyOptionEdit(
  currentOptions: readonly ProductFamilyOption[],
  members: readonly MemberOptionPair[],
  edit: FamilyOptionEdit
): FamilyResult<FamilyOptionEditResult> {
  if (edit.action === 'rename_option') {
    const idx = currentOptions.findIndex((o) => foldKey(o.name) === foldKey(edit.fromName));

    if (idx === -1) {
      return { ok: false, error: `Option "${edit.fromName}" not found` };
    }

    const oldName = currentOptions[idx]?.name ?? edit.fromName;
    const nextName = edit.toName.trim();
    const nextOptions = currentOptions.map((o, i) => (i === idx ? { ...o, name: nextName } : o));
    const validated = normalizeFamilyOptions(nextOptions);

    if (!validated.ok) {
      return validated;
    }

    const nextMembers = members.map((m) => {
      const nextVals: OptionValuesRecord = {};

      for (const [k, v] of Object.entries(m.optionValues)) {
        nextVals[foldKey(k) === foldKey(oldName) ? nextName : k] = v;
      }

      return { id: m.id, optionValues: sortRecord(nextVals) };
    });

    return { ok: true, value: { options: validated.value, members: nextMembers } };
  }

  if (edit.action === 'rename_value') {
    const idx = currentOptions.findIndex((o) => foldKey(o.name) === foldKey(edit.optionName));

    if (idx === -1) {
      return { ok: false, error: `Option "${edit.optionName}" not found` };
    }

    const opt = currentOptions[idx];

    if (!opt) {
      return { ok: false, error: `Option "${edit.optionName}" not found` };
    }

    const valIdx = opt.values.findIndex((v) => foldKey(v) === foldKey(edit.fromValue));

    if (valIdx === -1) {
      return { ok: false, error: `Value "${edit.fromValue}" not found in Option "${opt.name}"` };
    }

    const oldValue = opt.values[valIdx] ?? edit.fromValue;
    const nextValue = edit.toValue.trim();
    const nextOptions = currentOptions.map((o, i) =>
      i === idx ? { ...o, values: o.values.map((v, vi) => (vi === valIdx ? nextValue : v)) } : o
    );
    const validated = normalizeFamilyOptions(nextOptions);

    if (!validated.ok) {
      return validated;
    }

    const nextMembers = members.map((m) => {
      const nextVals: OptionValuesRecord = { ...m.optionValues };

      if (foldKey(nextVals[opt.name] ?? '') === foldKey(oldValue)) {
        nextVals[opt.name] = nextValue;
      }

      return { id: m.id, optionValues: sortRecord(nextVals) };
    });

    return { ok: true, value: { options: validated.value, members: nextMembers } };
  }

  if (edit.action === 'add_option') {
    const defaultVal = edit.defaultValue.trim();
    const rawValues = edit.values.some((v) => foldKey(v) === foldKey(defaultVal))
      ? edit.values
      : [defaultVal, ...edit.values];
    const nextOptions = [...currentOptions, { name: edit.optionName.trim(), values: rawValues }];
    const validated = normalizeFamilyOptions(nextOptions);

    if (!validated.ok) {
      return validated;
    }

    const addedOpt = validated.value[validated.value.length - 1];
    const canonicalDefault = addedOpt?.values.find((v) => foldKey(v) === foldKey(defaultVal));

    if (!addedOpt || !canonicalDefault) {
      return { ok: false, error: 'Default value must be included in Option values' };
    }

    const nextMembers = members.map((m) => ({
      id: m.id,
      optionValues: sortRecord({ ...m.optionValues, [addedOpt.name]: canonicalDefault }),
    }));

    return { ok: true, value: { options: validated.value, members: nextMembers } };
  }

  const idx = currentOptions.findIndex((o) => foldKey(o.name) === foldKey(edit.optionName));

  if (idx === -1) {
    return { ok: false, error: `Option "${edit.optionName}" not found` };
  }

  if (currentOptions.length <= 1) {
    return { ok: false, error: 'Cannot remove the last Option (use Ungroup to dissolve the Product Family)' };
  }

  const removedName = currentOptions[idx]?.name ?? edit.optionName;
  const nextOptions = currentOptions.filter((_, i) => i !== idx);
  const nextMembers: MemberOptionPair[] = [];

  for (const member of members) {
    const reduced: OptionValuesRecord = {};

    for (const [k, v] of Object.entries(member.optionValues)) {
      if (foldKey(k) !== foldKey(removedName)) {
        reduced[k] = v;
      }
    }

    const canonical = canonicalizeOptionValues(nextOptions, reduced);

    if (!canonical.ok) {
      return canonical;
    }

    nextMembers.push({ id: member.id, optionValues: canonical.value });
  }

  const collisionCheck = ensureNoMemberCollisions(nextMembers);

  if (!collisionCheck.ok) {
    return collisionCheck;
  }

  return { ok: true, value: { options: nextOptions, members: nextMembers } };
}
