import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { dbLockKey, isLockHeldByToken, resolvePgTarget, roleLockKey, sanitizePgChildEnv } from './run-e2e-pg.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function main() {
  const pg = resolvePgTarget(process.env, { root: ROOT });
  const hasLocks = isLockHeldByToken(`port:${pg.e2ePort}`, process.env.E2E_PORT_LOCK_TOKEN)
    && isLockHeldByToken(`build:${ROOT}`, process.env.E2E_BUILD_LOCK_TOKEN)
    && isLockHeldByToken(roleLockKey(pg, pg.appRole), process.env.E2E_APP_ROLE_LOCK_TOKEN)
    && isLockHeldByToken(roleLockKey(pg, pg.authRole), process.env.E2E_AUTH_ROLE_LOCK_TOKEN)
    && isLockHeldByToken(dbLockKey(pg, pg.runDb), process.env.E2E_RUNDB_LOCK_TOKEN);

  if (!hasLocks) {
    process.stderr.write("Refusing unmanaged E2E server startup. Run via 'pnpm test:uat' or 'pnpm test:e2e'.\n");
    process.exit(1);
  }

  if (!existsSync(join(ROOT, 'apps/web/dist/index.html'))) {
    process.stderr.write("Missing apps/web/dist/index.html. Run via 'pnpm test:uat' or 'pnpm test:e2e'.\n");
    process.exit(1);
  }

  const apiEnv = {
    ...sanitizePgChildEnv(process.env, pg),
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: pg.e2ePort,
    SERVE_WEB_DIST: 'true',
    ALLOW_DEV_SESSION_FALLBACK: 'true',
    SEED_DEMO_SHOP: 'true',
    CORS_ORIGINS: `http://127.0.0.1:${pg.e2ePort},http://localhost:${pg.e2ePort}`,
    BETTER_AUTH_URL: `http://127.0.0.1:${pg.e2ePort}`,
    DATABASE_ADMIN_URL: `postgresql://${pg.superUser}@${pg.host}:${pg.port}/${pg.runDb}${pg.urlQuery ?? ''}`,
    DATABASE_URL: pg.appUrl,
    DATABASE_AUTH_URL: pg.authUrl,
  };

  const child = spawn('pnpm', ['--filter', '@tezaccount/api', 'exec', 'tsx', 'src/index.ts'], {
    cwd: ROOT,
    env: apiEnv,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  let shuttingDown = false;
  let killFallback = null;

  const stopGroup = signal => {
    if (shuttingDown && signal !== 'SIGKILL') {
      return;
    }

    shuttingDown = true;

    if (signal !== 'SIGKILL' && !killFallback) {
      killFallback = setTimeout(() => {
        stopGroup('SIGKILL');
      }, 5_000);
      killFallback.unref();
    }

    if (process.platform !== 'win32') {
      try {
        process.kill(-process.pid, signal);

        return;
      } catch {
        /* Fallback to direct child signal */
      }
    }

    try {
      child.kill(signal);
    } catch {
      /* Already exited */
    }
  };
  const forwardSignal = signal => {
    stopGroup(signal);
  };
  const onParentClosed = () => {
    stopGroup('SIGTERM');
  };

  process.on('SIGINT', forwardSignal);
  process.on('SIGTERM', forwardSignal);
  process.on('SIGHUP', forwardSignal);

  if (process.env.E2E_STDIN_LIFECYCLE === '1') {
    process.stdin.resume();
    process.stdin.once('end', onParentClosed);
    process.stdin.once('close', onParentClosed);
  }

  child.on('exit', (code, signal) => {
    if (killFallback) {
      clearTimeout(killFallback);
    }

    process.off('SIGINT', forwardSignal);
    process.off('SIGTERM', forwardSignal);
    process.off('SIGHUP', forwardSignal);

    if (process.env.E2E_STDIN_LIFECYCLE === '1') {
      process.stdin.off('end', onParentClosed);
      process.stdin.off('close', onParentClosed);
    }

    process.exit(signal ? 1 : (code ?? 0));
  });
}

main();
