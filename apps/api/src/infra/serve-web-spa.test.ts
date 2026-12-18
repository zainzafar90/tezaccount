import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OpenAPIHono } from '@hono/zod-openapi';
import { afterEach, describe, expect, it } from 'vitest';
import { registerWebSpaFallback } from './serve-web-spa.js';
import type { ApiEnv } from './tenant-context.js';

describe('registerWebSpaFallback', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeApp() {
    const dir = join(tmpdir(), `tez-spa-test-${crypto.randomUUID()}`);

    dirs.push(dir);
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body>app</body></html>', 'utf8');
    writeFileSync(join(dir, 'sw.js'), 'self.addEventListener("fetch", () => {});', 'utf8');
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.info("ok");', 'utf8');

    const app = new OpenAPIHono<ApiEnv>();

    registerWebSpaFallback(app, true, dir);

    return app;
  }

  it('serves sw.js with no-cache and immutable assets with 1-year caching', async () => {
    const app = makeApp();
    const swRes = await app.request('/sw.js');
    const jsRes = await app.request('/assets/index-abc.js');

    expect(swRes.status).toBe(200);
    expect(swRes.headers.get('cache-control')).toBe('no-cache');
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('returns 404 for missing /assets/* files instead of SPA index.html', async () => {
    const app = makeApp();
    const missing = await app.request('/assets/missing-chunk.js');
    const spaRoute = await app.request('/khata');

    expect(missing.status).toBe(404);
    expect(spaRoute.status).toBe(200);
    expect(spaRoute.headers.get('cache-control')).toBe('no-cache');
    expect(await spaRoute.text()).toContain('<body>app</body>');
  });
});
