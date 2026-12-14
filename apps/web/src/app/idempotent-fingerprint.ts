export type StoredIdemEntry = { key: string; createdAt: number };

const STORAGE_KEY = 'tezaccount:idem:v1';
const blobIds = new WeakMap<Blob, number>();
let nextBlobId = 1;

export function defaultIdemStorage(): Storage | null {
  try {
    return typeof globalThis.sessionStorage === 'undefined' ? null : globalThis.sessionStorage;
  } catch {
    return null;
  }
}

export function readStoredIdemKeys(storage: Storage | null): Array<[string, StoredIdemEntry]> {
  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (!parsed || typeof parsed !== 'object') {
      return [];
    }

    const out: Array<[string, StoredIdemEntry]> = [];

    for (const [slot, val] of Object.entries(parsed as Record<string, unknown>)) {
      const rec = val && typeof val === 'object' ? (val as Partial<StoredIdemEntry>) : null;

      if (rec && typeof rec.key === 'string' && typeof rec.createdAt === 'number') {
        out.push([slot, { key: rec.key, createdAt: rec.createdAt }]);
      }
    }

    return out;
  } catch {
    return [];
  }
}

export function writeStoredIdemKeys(storage: Storage | null, entries: Iterable<[string, StoredIdemEntry]>): void {
  if (!storage) {
    return;
  }

  try {
    const out: Record<string, StoredIdemEntry> = {};
    let count = 0;

    for (const [slot, entry] of entries) {
      out[slot] = { key: entry.key, createdAt: entry.createdAt };
      count += 1;
    }

    if (count === 0) {
      storage.removeItem(STORAGE_KEY);
    } else {
      storage.setItem(STORAGE_KEY, JSON.stringify(out));
    }
  } catch {
    /* Ignore quota or private-mode errors */
  }
}

function sortedEntries(entries: Array<[string, unknown]>): Array<[string, unknown]> {
  return entries.sort(([a], [b]) => (a < b ? -1 : Number(a > b)));
}

function canonicalObject(value: object, ancestors: WeakSet<object>): unknown {
  if (value instanceof Date) {
    return { __t: 'Date', v: Number.isNaN(value.getTime()) ? 'Invalid' : value.toISOString() };
  }

  if (value instanceof Blob) {
    const file = value instanceof File ? value : null;
    const id = blobIds.get(value) ?? nextBlobId++;

    blobIds.set(value, id);

    return { __t: 'File', id, name: file?.name, size: value.size, type: value.type, lastModified: file?.lastModified };
  }

  if (ancestors.has(value)) {
    return { __t: 'Circular' };
  }

  ancestors.add(value);
  const result = canonicalContainer(value, ancestors);

  ancestors.delete(value);

  return result;
}

function canonicalContainer(value: object, ancestors: WeakSet<object>): unknown {
  const walk = (item: unknown): unknown => canonical(item, ancestors);

  if (Array.isArray(value)) {
    return value.map(walk);
  }

  if (value instanceof Map) {
    return { __t: 'Map', v: sortedEntries([...value].map(([k, v]) => [JSON.stringify(walk(k)), walk(v)])) };
  }

  if (value instanceof Set) {
    return { __t: 'Set', v: [...value].map((item) => JSON.stringify(walk(item))).sort() };
  }

  return Object.fromEntries(sortedEntries(Object.entries(value).map(([k, v]): [string, unknown] => [k, walk(v)])));
}

function canonical(value: unknown, ancestors: WeakSet<object>): unknown {
  if (value === undefined) {
    return { __t: 'Undefined' };
  }

  if (typeof value === 'bigint') {
    return { __t: 'BigInt', v: value.toString() };
  }

  if (value !== null && typeof value === 'object') {
    return canonicalObject(value, ancestors);
  }

  return value;
}

export function fingerprintOf(value: unknown): string {
  return JSON.stringify(canonical(value, new WeakSet()));
}
