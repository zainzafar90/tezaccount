import { useMutation, type UseMutationOptions, type UseMutationResult } from '@tanstack/react-query';
import { useState } from 'react';
import { getActiveBranchId } from './active-branch';
import { ApiHttpError } from './http-client';

export type IdempotentMutationFn<TVariables, TData> = (variables: TVariables, idempotencyKey: string) => Promise<TData>;

export type IdempotencyTracker = { run<TVars, TData>(vars: TVars, fn: IdempotentMutationFn<TVars, TData>): Promise<TData> };

export interface IdempotencyTrackerOptions {
  scope: string;
  mintKey?: () => string;
  getScopeContext?: () => string;
}

type PendingEntry = { key: string; ambiguous: boolean; inFlight: number };

const SCOPE_SEPARATOR = '::';
const pendingKeys = new Map<string, PendingEntry>();
const blobIds = new WeakMap<Blob, number>();
let nextBlobId = 1;

export function idempotencyHeaders(idempotencyKey?: string): Record<string, string> {
  return idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
}

export function isDefinitiveRejection(error: unknown): boolean {
  return error instanceof ApiHttpError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

export function clearIdempotencyScope(scope: string): void {
  const prefix = `${scope}${SCOPE_SEPARATOR}`;

  for (const slot of [...pendingKeys.keys()]) {
    if (slot.startsWith(prefix)) {
      pendingKeys.delete(slot);
    }
  }
}

export function clearAllIdempotencyKeys(): void {
  pendingKeys.clear();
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
    return { __t: 'Set', v: [...value].map(item => JSON.stringify(walk(item))).sort() };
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

function explicitKey(variables: unknown): string | null {
  const raw = variables && typeof variables === 'object' && 'idempotencyKey' in variables ? variables.idempotencyKey : null;

  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

function acquire(slot: string, mintKey: () => string): PendingEntry {
  const entry = pendingKeys.get(slot) ?? { key: mintKey(), ambiguous: false, inFlight: 0 };

  entry.inFlight += 1;
  pendingKeys.set(slot, entry);

  return entry;
}

function resolveEntry(slot: string, entry: PendingEntry): void {
  entry.inFlight -= 1;

  if (pendingKeys.get(slot) === entry) {
    pendingKeys.delete(slot);
  }
}

function rejectEntry(slot: string, entry: PendingEntry, error: unknown): void {
  entry.inFlight -= 1;

  if (pendingKeys.get(slot) !== entry) {
    return;
  }

  if (!isDefinitiveRejection(error)) {
    entry.ambiguous = true;

    return;
  }

  if (!entry.ambiguous && entry.inFlight === 0) {
    pendingKeys.delete(slot);
  }
}

export function createIdempotencyTracker(options: IdempotencyTrackerOptions): IdempotencyTracker {
  const { scope, mintKey = () => crypto.randomUUID(), getScopeContext = () => getActiveBranchId() ?? 'all' } = options;

  return {
    run(variables, mutationFn) {
      const explicit = explicitKey(variables);

      if (explicit) {
        return mutationFn(variables, explicit);
      }

      const slot = [scope, getScopeContext(), fingerprintOf(variables)].join(SCOPE_SEPARATOR);
      const entry = acquire(slot, mintKey);

      return mutationFn(variables, entry.key).then(
        (data) => {
          resolveEntry(slot, entry);

          return data;
        },
        (error: unknown) => {
          rejectEntry(slot, entry, error);

          throw error;
        }
      );
    },
  };
}

type IdempotentMutationOptions<TData, TVariables> = Omit<UseMutationOptions<TData, Error, TVariables>, 'mutationFn'> & {
  idempotencyScope: string;
  mutationFn: IdempotentMutationFn<TVariables, TData>;
};

export function useIdempotentMutation<TData, TVariables>(
  options: IdempotentMutationOptions<TData, TVariables>
): UseMutationResult<TData, Error, TVariables> {
  const { mutationFn, idempotencyScope, ...rest } = options;
  const [tracker] = useState(() => createIdempotencyTracker({ scope: idempotencyScope }));

  return useMutation({ ...rest, mutationFn: (variables: TVariables) => tracker.run(variables, mutationFn) });
}
