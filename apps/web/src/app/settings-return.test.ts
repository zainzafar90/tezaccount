import { describe, expect, it } from 'vitest';
import { isReturnableUrl, readSettingsReturnUrl, rememberSettingsReturnUrl, type ReturnUrlStore } from './settings-return';

function memoryStore(): ReturnUrlStore {
  const values = new Map<string, string>();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('settings return url', () => {
  it('keeps the exact previous route with its query params', () => {
    const store = memoryStore();

    rememberSettingsReturnUrl('/sales/invoices?status=open&page=2&q=SI-0002', store);

    expect(readSettingsReturnUrl(store)).toBe('/sales/invoices?status=open&page=2&q=SI-0002');
  });

  it('never stores settings screens, unknown paths or external urls', () => {
    const store = memoryStore();

    rememberSettingsReturnUrl('/accounts/tax?year=2026', store);
    rememberSettingsReturnUrl('/settings?settingsTab=columns', store);
    rememberSettingsReturnUrl('/governance', store);
    rememberSettingsReturnUrl('//evil.example/phish', store);
    rememberSettingsReturnUrl('/not-a-route', store);

    expect(readSettingsReturnUrl(store)).toBe('/accounts/tax?year=2026');
    expect(isReturnableUrl('https://evil.example')).toBe(false);
  });

  it('falls back to the dashboard when nothing was remembered', () => {
    expect(readSettingsReturnUrl(memoryStore())).toBe('/');
    expect(readSettingsReturnUrl(null)).toBe('/');
  });
});
