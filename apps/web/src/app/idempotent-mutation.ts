import { useMutation, type UseMutationOptions, type UseMutationResult } from '@tanstack/react-query';
import { useState } from 'react';
import { getActiveBranchId } from './active-branch';
import { ApiHttpError } from './http-client';
import { defaultIdemStorage, fingerprintOf, readStoredIdemKeys, writeStoredIdemKeys } from './idempotent-fingerprint';

export { fingerprintOf } from './idempotent-fingerprint';

export type IdempotentMutationFn<TVariables, TData> = (variables: TVariables, idempotencyKey: string) => Promise<TData>;
export type IdempotencyTracker = { run<TVars, TData>(vars: TVars, fn: IdempotentMutationFn<TVars, TData>): Promise<TData> };

export interface IdempotencyTrackerOptions {
  scope: string;
  mintKey?: () => string;
  getScopeContext?: () => string;
  storage?: Storage | null;
  now?: () => number;
  ttlMs?: number;
}

type PendingEntry = { key: string; ambiguous: boolean; inFlight: number; createdAt: number };

const SCOPE_SEPARATOR = '::';
const DEFAULT_TTL_MS = 10 * 60 * 1000;
const pendingKeys = new Map<string, PendingEntry>();
let hydratedStorage: Storage | null | undefined;

function hydrate(storage: Storage | null, now: number, ttlMs: number): void {
  if (!storage || hydratedStorage === storage) {
    return;
  }

  hydratedStorage = storage;

  for (const [slot, { key, createdAt }] of readStoredIdemKeys(storage)) {
    if (now - createdAt < ttlMs && !pendingKeys.has(slot)) {
      pendingKeys.set(slot, { key, ambiguous: true, inFlight: 0, createdAt });
    }
  }
}

function pruneExpired(now: number, ttlMs: number): boolean {
  let removed = false;

  for (const [slot, entry] of [...pendingKeys]) {
    if (entry.inFlight === 0 && now - entry.createdAt >= ttlMs) {
      pendingKeys.delete(slot);
      removed = true;
    }
  }

  return removed;
}

export function idempotencyHeaders(idempotencyKey?: string): Record<string, string> {
  return idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
}

export function isDefinitiveRejection(error: unknown): boolean {
  return error instanceof ApiHttpError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

export function clearIdempotencyScope(scope: string, storage: Storage | null = defaultIdemStorage()): void {
  hydrate(storage, Date.now(), DEFAULT_TTL_MS);
  const prefix = `${scope}${SCOPE_SEPARATOR}`;

  for (const slot of [...pendingKeys.keys()]) {
    if (slot.startsWith(prefix)) {
      pendingKeys.delete(slot);
    }
  }

  writeStoredIdemKeys(storage, pendingKeys);
}

export function clearAllIdempotencyKeys(storage: Storage | null = defaultIdemStorage()): void {
  pendingKeys.clear();
  hydratedStorage = undefined;
  writeStoredIdemKeys(storage, pendingKeys);
}

function explicitKey(variables: unknown): string | null {
  const raw = variables && typeof variables === 'object' && 'idempotencyKey' in variables ? variables.idempotencyKey : null;

  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

function acquire(slot: string, mintKey: () => string, now: number, storage: Storage | null): PendingEntry {
  const entry = pendingKeys.get(slot) ?? { key: mintKey(), ambiguous: false, inFlight: 0, createdAt: now };

  entry.inFlight += 1;
  pendingKeys.set(slot, entry);
  writeStoredIdemKeys(storage, pendingKeys);

  return entry;
}

function resolveEntry(slot: string, scopeContextPrefix: string, entry: PendingEntry, storage: Storage | null): void {
  entry.inFlight -= 1;

  if (pendingKeys.get(slot) === entry) {
    pendingKeys.delete(slot);
  }

  for (const [otherSlot, other] of [...pendingKeys]) {
    if (otherSlot.startsWith(scopeContextPrefix) && other.inFlight === 0) {
      pendingKeys.delete(otherSlot);
    }
  }

  writeStoredIdemKeys(storage, pendingKeys);
}

function rejectEntry(slot: string, entry: PendingEntry, error: unknown, storage: Storage | null): void {
  entry.inFlight -= 1;

  if (pendingKeys.get(slot) !== entry) {
    return;
  }

  if (!isDefinitiveRejection(error)) {
    entry.ambiguous = true;
    writeStoredIdemKeys(storage, pendingKeys);

    return;
  }

  if (!entry.ambiguous && entry.inFlight === 0) {
    pendingKeys.delete(slot);
    writeStoredIdemKeys(storage, pendingKeys);
  }
}

export function createIdempotencyTracker(options: IdempotencyTrackerOptions): IdempotencyTracker {
  const {
    scope, mintKey = () => crypto.randomUUID(), getScopeContext = () => getActiveBranchId() ?? 'all',
    storage = defaultIdemStorage(), now = () => Date.now(), ttlMs = DEFAULT_TTL_MS,
  } = options;

  return {
    run(variables, mutationFn) {
      const explicit = explicitKey(variables);

      if (explicit) {
        return mutationFn(variables, explicit);
      }

      const currentNow = now();

      hydrate(storage, currentNow, ttlMs);

      if (pruneExpired(currentNow, ttlMs)) {
        writeStoredIdemKeys(storage, pendingKeys);
      }

      const scopeContextPrefix = `${scope}${SCOPE_SEPARATOR}${getScopeContext()}${SCOPE_SEPARATOR}`;
      const slot = `${scopeContextPrefix}${fingerprintOf(variables)}`;
      const entry = acquire(slot, mintKey, currentNow, storage);

      return mutationFn(variables, entry.key).then(
        (data) => {
          resolveEntry(slot, scopeContextPrefix, entry, storage);

          return data;
        },
        (error: unknown) => {
          rejectEntry(slot, entry, error, storage);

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
