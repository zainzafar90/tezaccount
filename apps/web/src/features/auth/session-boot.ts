import { ApiHttpError, parseJsonResponse } from '../../app/http-client';

export const SESSION_HINT_KEY = 'tezaccount_shell_hint';

export interface SessionShellHint {
  orgName: string;
  fiscalMode: string;
  scope: string;
}

interface ShellHintSession {
  authenticated: boolean;
  hasOrganization: boolean;
  organization: { name: string; fiscalMode?: string } | null;
}

declare global {
  interface Window {
    __tzSessionBoot?: Promise<Response>;
  }
}

function getStorage(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
  if (storage) {
    return storage;
  }

  return typeof window === 'undefined' ? null : window.localStorage;
}

function parseShellHint(raw: string | null): SessionShellHint | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    const record = parsed as { orgName?: unknown; fiscalMode?: unknown; scope?: unknown };

    if (typeof record.orgName !== 'string' || !record.orgName.trim()) {
      return null;
    }

    return {
      orgName: record.orgName.trim(),
      fiscalMode: typeof record.fiscalMode === 'string' && record.fiscalMode ? record.fiscalMode : 'off',
      scope: typeof record.scope === 'string' ? record.scope : '',
    };
  } catch {
    return null;
  }
}

export function readSessionShellHint(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): SessionShellHint | null {
  try {
    return parseShellHint(getStorage(storage)?.getItem(SESSION_HINT_KEY) ?? null);
  } catch {
    return null;
  }
}

export function clearSessionShellHint(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): void {
  try {
    getStorage(storage)?.removeItem(SESSION_HINT_KEY);
  } catch {
    /* Private mode blocks storage */
  }
}

export function writeSessionShellHint(
  session: ShellHintSession | null,
  scope = '',
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  if (!session?.authenticated || !session.hasOrganization || !session.organization?.name) {
    clearSessionShellHint(storage);

    return;
  }

  const hint: SessionShellHint = {
    orgName: session.organization.name,
    fiscalMode: session.organization.fiscalMode || 'off',
    scope,
  };

  try {
    getStorage(storage)?.setItem(SESSION_HINT_KEY, JSON.stringify(hint));
  } catch {
    /* Private mode blocks storage */
  }
}

export function clearBootSession(): void {
  if (typeof window !== 'undefined') {
    delete window.__tzSessionBoot;
  }
}

function createAbortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError');
}

function awaitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }

  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError());

    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
}

async function resolveBootResponse<T>(pending: Promise<Response>, signal?: AbortSignal): Promise<T | null> {
  let response: Response;

  try {
    response = await awaitWithAbort(pending, signal);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }

    throw new ApiHttpError(
      error instanceof Error ? error.message : 'Network error',
      0,
      { code: 'networkError', params: { status: 0 } }
    );
  }

  if (response.status === 401) {
    return null;
  }

  return parseJsonResponse<T>(response);
}

export function consumeBootSession<T>(signal?: AbortSignal): Promise<T | null> | null {
  if (typeof window === 'undefined' || !window.__tzSessionBoot) {
    return null;
  }

  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }

  const pending = window.__tzSessionBoot;

  delete window.__tzSessionBoot;

  return resolveBootResponse<T>(pending, signal);
}
