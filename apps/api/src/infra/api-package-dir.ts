import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_PARENT_STEPS = 6;

export function resolveApiPackageDir(moduleUrl: string): string {
  const startDir = dirname(fileURLToPath(moduleUrl));
  let current = startDir;

  for (let step = 0; step <= MAX_PARENT_STEPS; step += 1) {
    if (existsSync(join(current, 'package.json'))) {
      return current;
    }

    const parent = dirname(current);

    if (parent === current) {
      break;
    }

    current = parent;
  }

  return resolve(startDir, '..');
}
