import { z } from '@hono/zod-openapi';

const uuidSchema = z.string().uuid();

export function uuidListSchema(maxItems = 50) {
  return z.string().max(maxItems * 38).refine((val) => {
    const parts = val.split(',').map((s) => s.trim()).filter(Boolean);

    return parts.length > 0 && parts.length <= maxItems && parts.every((s) => uuidSchema.safeParse(s).success);
  }).optional();
}

export function enumListSchema<const T extends readonly [string, ...string[]]>(values: T) {
  const allowed = new Set<string>(values);

  return z.string().max(400).refine((val) => {
    const parts = val.split(',').map((s) => s.trim()).filter(Boolean);

    return parts.length > 0 && parts.length <= values.length + 1 && parts.every((s) => allowed.has(s));
  }).optional();
}

export function splitCsv<T extends string = string>(raw?: string): T[] | undefined {
  if (!raw) {
    return undefined;
  }

  const out = [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))] as T[];

  return out.length > 0 ? out : undefined;
}

export function mergeFilterValues<T extends string>(
  plural?: readonly T[],
  singular?: T,
  ignore?: T
): T[] | undefined {
  let raw: T[] = [];

  if (plural && plural.length > 0) {
    raw = [...plural];
  } else if (singular) {
    raw = [singular];
  }

  const out = [...new Set(raw.filter((v) => v && v !== ignore))];

  return out.length > 0 ? out : undefined;
}
