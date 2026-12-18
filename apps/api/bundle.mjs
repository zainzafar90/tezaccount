import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(apiDir, 'dist');
const apiRequire = createRequire(import.meta.url);
const tsxRequire = createRequire(apiRequire.resolve('tsx/package.json'));
const { build } = tsxRequire('esbuild');

const externalThirdParty = {
  name: 'external-third-party',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith('@tezaccount/') || args.path.startsWith('node:')) {
        return null;
      }

      return { path: args.path, external: true };
    });
  },
};

await rm(outDir, { recursive: true, force: true });

await build({
  entryPoints: [resolve(apiDir, 'src/index.ts')],
  outfile: resolve(outDir, 'index.mjs'),
  tsconfig: resolve(apiDir, 'tsconfig.json'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  minifySyntax: true,
  minifyWhitespace: true,
  plugins: [externalThirdParty],
});
