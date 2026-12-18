import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const OPTIONAL_SHELL_STATIC = ['/site.webmanifest', '/favicon.ico', '/icon-192.png'];
const POS_LOCALE_RE = /\/i18n\/locales\/(en|roman)\/(pos|masters|sales|common|nav|ui|auth)\.json$/;

interface BundleChunkLike {
  type: string;
  fileName: string;
  facadeModuleId?: string | null;
  imports?: string[];
  viteMetadata?: { importedCss?: Set<string> };
}

function extractHtmlAssets(html: string): string[] {
  const urls = new Set<string>();

  for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
    if (match[1]) {
      urls.add(match[1]);
    }
  }

  return [...urls].sort();
}

function collectPosBundleAssets(bundle: Record<string, BundleChunkLike>): string[] {
  const urls = new Set<string>();
  const queue = Object.values(bundle)
    .filter((item) => item.type === 'chunk' && (/(^|\/)(pos-page|pos)-[^/]+\.js$/.test(item.fileName) || Boolean(item.facadeModuleId && POS_LOCALE_RE.test(item.facadeModuleId))))
    .map((item) => item.fileName);

  while (queue.length > 0) {
    const fileName = queue.pop();

    if (!fileName || urls.has(`/${fileName}`)) {
      continue;
    }

    urls.add(`/${fileName}`);

    const chunk = bundle[fileName];

    if (!chunk || chunk.type !== 'chunk') {
      continue;
    }

    for (const css of chunk.viteMetadata?.importedCss ?? []) {
      urls.add(`/${css}`);
    }

    for (const dep of chunk.imports ?? []) {
      queue.push(dep);
    }
  }

  return [...urls].sort();
}

export function renderServiceWorkerSource(
  version: string,
  essentialAssets: readonly string[],
  optionalAssets: readonly string[] = []
): string {
  return [
    `const SW_VERSION = ${JSON.stringify(version)};`,
    `const SHELL_CACHE = 'tez-shell-' + SW_VERSION;`,
    `const RUNTIME_CACHE = 'tez-runtime-assets-v1';`,
    `const ESSENTIAL_ASSETS = ${JSON.stringify(essentialAssets)};`,
    `const OPTIONAL_STATIC = ${JSON.stringify(OPTIONAL_SHELL_STATIC)};`,
    `const OPTIONAL_ASSETS = ${JSON.stringify(optionalAssets)};`,
    `const MAX_RUNTIME_ASSETS = 180;`,
    `function isBypassedPath(pathname) {`,
    `  return pathname === '/api' || pathname.startsWith('/api/') || pathname === '/docs' || pathname.startsWith('/docs/') || pathname === '/sw.js' || pathname === '/privacy.html' || pathname === '/delete-account.html' || /^\\/khata\\/[^/]+/.test(pathname);`,
    `}`,
    `function isValidAssetResponse(pathname, res) {`,
    `  if (!res || !res.ok || res.type !== 'basic') { return false; }`,
    `  const ct = (res.headers.get('content-type') || '').toLowerCase();`,
    `  if (ct.includes('text/html')) { return false; }`,
    `  if (/\\.m?js$/i.test(pathname)) { return ct.includes('javascript'); }`,
    `  if (/\\.css$/i.test(pathname)) { return ct.includes('text/css'); }`,
    `  return true;`,
    `}`,
    `async function trimRuntimeCache(cache) {`,
    `  try {`,
    `    const keys = await cache.keys();`,
    `    for (let i = 0; i < keys.length - MAX_RUNTIME_ASSETS; i += 1) { await cache.delete(keys[i]); }`,
    `  } catch {}`,
    `}`,
    `self.addEventListener('install', (event) => {`,
    `  event.waitUntil((async () => {`,
    `    const shell = await caches.open(SHELL_CACHE);`,
    `    const htmlRes = await fetch(new Request('/index.html', { cache: 'reload' }));`,
    `    const htmlCt = (htmlRes.headers.get('content-type') || '').toLowerCase();`,
    `    if (!htmlRes.ok || htmlRes.type !== 'basic' || !htmlCt.includes('text/html')) { throw new Error('Bad shell HTML'); }`,
    `    await shell.put('/index.html', htmlRes);`,
    `    await Promise.all(ESSENTIAL_ASSETS.map(async (url) => {`,
    `      const res = await fetch(url);`,
    `      if (!isValidAssetResponse(url, res)) { throw new Error('Bad essential asset: ' + url); }`,
    `      await shell.put(url, res);`,
    `    }));`,
    `    await Promise.allSettled(OPTIONAL_STATIC.map(async (url) => {`,
    `      const res = await fetch(new Request(url, { cache: 'reload' }));`,
    `      if (res.ok && res.type === 'basic') { await shell.put(url, res); }`,
    `    }));`,
    `    await Promise.allSettled(OPTIONAL_ASSETS.map(async (url) => {`,
    `      const res = await fetch(url);`,
    `      if (isValidAssetResponse(url, res)) { await shell.put(url, res); }`,
    `    }));`,
    `  })());`,
    `});`,
    `self.addEventListener('activate', (event) => {`,
    `  event.waitUntil((async () => {`,
    `    try {`,
    `      const names = await caches.keys();`,
    `      const old = names.filter((n) => (n.startsWith('tez-shell-') && n !== SHELL_CACHE) || n === 'tez-assets-v1');`,
    `      await Promise.all(old.map((n) => caches.delete(n)));`,
    `    } catch {}`,
    `  })());`,
    `});`,
    `self.addEventListener('fetch', (event) => {`,
    `  const req = event.request;`,
    `  if (req.method !== 'GET') { return; }`,
    `  const url = new URL(req.url);`,
    `  if (url.origin !== self.location.origin || isBypassedPath(url.pathname)) { return; }`,
    `  if (req.mode === 'navigate') {`,
    `    event.respondWith((async () => {`,
    `      try {`,
    `        const res = await fetch(req);`,
    `        const ct = (res.headers.get('content-type') || '').toLowerCase();`,
    `        if (res.ok && res.type === 'basic' && ct.includes('text/html')) {`,
    `          const copy = res.clone();`,
    `          event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.put('/index.html', copy)).catch(() => undefined));`,
    `        }`,
    `        return res;`,
    `      } catch {`,
    `        const cached = await caches.match('/index.html', { cacheName: SHELL_CACHE }) || await caches.match('/index.html');`,
    `        if (cached) { return cached; }`,
    `        throw new Error('Offline');`,
    `      }`,
    `    })());`,
    `    return;`,
    `  }`,
    `  if (url.pathname.startsWith('/assets/')) {`,
    `    event.respondWith((async () => {`,
    `      try {`,
    `        const pinned = await caches.match(req, { cacheName: SHELL_CACHE });`,
    `        if (pinned) { return pinned; }`,
    `        const hit = await caches.match(req, { cacheName: RUNTIME_CACHE });`,
    `        if (hit) { return hit; }`,
    `      } catch {}`,
    `      const res = await fetch(req);`,
    `      if (isValidAssetResponse(url.pathname, res)) {`,
    `        const copy = res.clone();`,
    `        event.waitUntil(caches.open(RUNTIME_CACHE).then(async (rt) => { await rt.put(req, copy); await trimRuntimeCache(rt); }).catch(() => undefined));`,
    `      }`,
    `      return res;`,
    `    })());`,
    `  }`,
    `});`,
    ``,
  ].join('\n');
}

export function serviceWorkerPlugin(): Plugin {
  let outDir = 'dist';
  let posAssets: string[] = [];

  return {
    name: 'tezaccount-static-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle(_options, bundle) {
      posAssets = collectPosBundleAssets(bundle as Record<string, BundleChunkLike>);
    },
    closeBundle() {
      const indexPath = join(outDir, 'index.html');

      if (!existsSync(indexPath)) {
        return;
      }

      const html = readFileSync(indexPath, 'utf8');
      const essential = extractHtmlAssets(html);
      const essentialSet = new Set(essential);
      const optional = posAssets.filter((url) => !essentialSet.has(url));
      const version = createHash('sha256').update(html).update([...essential, ...optional].join('\n')).digest('hex').slice(0, 12);

      writeFileSync(join(outDir, 'sw.js'), renderServiceWorkerSource(version, essential, optional), 'utf8');
    },
  };
}
