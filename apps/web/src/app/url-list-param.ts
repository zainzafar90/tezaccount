import { useCallback, useMemo } from 'react';
import { useUrlParam } from './url-state';

export function parseCsvValues(raw: string, allowed?: readonly string[]): string[] {
  const parts = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => s && s !== 'all'))];

  if (!allowed) {
    return parts;
  }

  const allowSet = new Set(allowed);

  return parts.filter((part) => allowSet.has(part));
}

export function useUrlListParam(
  key: string,
  legacyKey?: string,
  options?: { allowed?: readonly string[]; onReset?: () => void }
): [string[], (next: string[]) => void] {
  const [rawPlural, setRawPlural] = useUrlParam(key, '');
  const [rawLegacy, setRawLegacy] = useUrlParam(legacyKey ?? `__unused_${key}`, '');
  const allowed = options?.allowed;
  const onReset = options?.onReset;
  const source = rawPlural || (legacyKey ? rawLegacy : '');
  const values = useMemo(() => parseCsvValues(source, allowed), [source, allowed]);

  const setValues = useCallback(
    (next: string[]) => {
      const unique = [...new Set(next.map((v) => v.trim()).filter((v) => v && v !== 'all'))];

      if (legacyKey && rawLegacy) {
        setRawLegacy('');
      }

      setRawPlural(unique.join(','));
      onReset?.();
    },
    [legacyKey, rawLegacy, setRawLegacy, setRawPlural, onReset]
  );

  return [values, setValues];
}
