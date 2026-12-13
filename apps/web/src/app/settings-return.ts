import { sectionFromPath } from './section-paths';
import { isSettingsSection } from './settings-nav';

const STORAGE_KEY = 'tezaccount:settings-return';
const FALLBACK_URL = '/';

export interface ReturnUrlStore {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function sessionStore(): ReturnUrlStore | null {
  return typeof window === 'undefined' ? null : window.sessionStorage;
}

export function isReturnableUrl(url: string): boolean {
  if (!url.startsWith('/') || url.startsWith('//')) {
    return false;
  }

  const pathname = url.split(/[?#]/)[0] ?? '';
  const section = sectionFromPath(pathname);

  return section !== null && !isSettingsSection(section);
}

export function rememberSettingsReturnUrl(url: string, store: ReturnUrlStore | null = sessionStore()): void {
  if (!store || !isReturnableUrl(url)) {
    return;
  }

  store.setItem(STORAGE_KEY, url);
}

export function readSettingsReturnUrl(store: ReturnUrlStore | null = sessionStore()): string {
  const saved = store?.getItem(STORAGE_KEY) ?? '';

  return isReturnableUrl(saved) ? saved : FALLBACK_URL;
}
