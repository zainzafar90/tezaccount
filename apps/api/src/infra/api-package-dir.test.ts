import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveApiPackageDir } from './api-package-dir.js';

describe('resolveApiPackageDir', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves the apps/api package root with bundled assets and sibling web directory', () => {
    const apiDir = resolveApiPackageDir(import.meta.url);

    expect(existsSync(join(apiDir, 'package.json'))).toBe(true);
    expect(existsSync(join(apiDir, 'assets', 'fonts', 'NotoNaskhArabic-Regular.ttf'))).toBe(true);
    expect(existsSync(resolve(apiDir, '../web/package.json'))).toBe(true);
  });

  it('resolves the same package root from both deep source files and shallow dist bundles', () => {
    const pkgDir = join(tmpdir(), `tez-pkg-dir-${crypto.randomUUID()}`);

    tempDirs.push(pkgDir);
    mkdirSync(join(pkgDir, 'dist'), { recursive: true });
    mkdirSync(join(pkgDir, 'src', 'modules', 'pdf'), { recursive: true });
    writeFileSync(join(pkgDir, 'package.json'), '{"name":"@tezaccount/api"}\n', 'utf8');

    const distBundleUrl = pathToFileURL(join(pkgDir, 'dist', 'index.mjs')).href;
    const sourceModuleUrl = pathToFileURL(join(pkgDir, 'src', 'modules', 'pdf', 'helper.ts')).href;

    expect(resolveApiPackageDir(distBundleUrl)).toBe(pkgDir);
    expect(resolveApiPackageDir(sourceModuleUrl)).toBe(pkgDir);
  });
});
