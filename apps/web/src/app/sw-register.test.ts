import { describe, expect, it } from 'vitest';
import { renderServiceWorkerSource } from '../../vite-sw-plugin';
import { shouldRegisterServiceWorker } from './sw-register';

describe('service worker registration and script safety', () => {
  it('registers only on production secure origins and never on public share links', () => {
    expect(shouldRegisterServiceWorker('/', 'https:', 'tezaccount.com', true)).toBe(true);
    expect(shouldRegisterServiceWorker('/pos', 'http:', '127.0.0.1', true)).toBe(true);
    expect(shouldRegisterServiceWorker('/khata', 'https:', 'tezaccount.com', true)).toBe(true);
    expect(shouldRegisterServiceWorker('/khata/secret-token', 'https:', 'tezaccount.com', true)).toBe(false);
    expect(shouldRegisterServiceWorker('/', 'http:', 'tezaccount.com', true)).toBe(false);
    expect(shouldRegisterServiceWorker('/', 'https:', 'tezaccount.com', false)).toBe(false);
  });

  it('emits a static-shell worker that bypasses /api/*, validates asset MIME types, and avoids mid-session takeover', () => {
    const src = renderServiceWorkerSource('abc123def456', ['/assets/index-1.js'], ['/assets/pos-page-1.js']);

    expect(src).toContain('const SW_VERSION = "abc123def456"');
    expect(src).toContain("pathname.startsWith('/api/')");
    expect(src).toContain('/^\\/khata\\/[^/]+/.test(pathname)');
    expect(src).toContain("pathname === '/sw.js'");
    expect(src).toContain("ct.includes('text/html')");
    expect(src).toContain("const RUNTIME_CACHE = 'tez-runtime-assets-v1'");
    expect(src).toContain("throw new Error('Bad essential asset: ' + url)");
    expect(src).toContain('event.waitUntil(');
    expect(src).not.toContain('skipWaiting');
    expect(src).not.toContain('clients.claim');
    expect(src).toContain('/assets/pos-page-1.js');
  });
});
