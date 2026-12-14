import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';

import {
  buildE2eChildEnv,
  canonicalLockHost,
  computeDbSchemaHash,
  dbLockKey,
  ensureTemplateDb,
  isDiscoveryOnlyArgs,
  parsePgGucList,
  resolvePgTarget,
  roleLockKey,
  runPsql,
  sanitizePgChildEnv,
  selectPlaywrightArgs,
  spawnWithLockSignal,
  startManagedE2eServer,
  tempTemplateDbNames,
  withFileLock,
  withFileLocks,
  withPgAdvisoryLocks,
} from '../e2e/run-e2e.mjs';
import {
  clearTemplateRecoveryJournal,
  createToolShimsIfNeeded,
  isLockHeldByToken,
  lockFilePath,
  readTemplateRecoveryJournal,
  templateRecoveryPath,
  writeTemplateRecoveryJournal,
} from '../e2e/run-e2e-pg.mjs';

test('selectPlaywrightArgs preserves uatSpecs for --uat with flags including short aliases and optional/variadic values', () => {
  const uatSpecs = ['e2e/uat-all-routes-surface.spec.ts', 'e2e/uat-uncovered-features.spec.ts'];

  assert.deepEqual(selectPlaywrightArgs(['--uat'], uatSpecs), uatSpecs);
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--', '--grep', 'Divisions'], uatSpecs),
    [...uatSpecs, '--grep', 'Divisions'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '-G', 'smoke'], uatSpecs),
    [...uatSpecs, '-G', 'smoke'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--grep-invert', 'smoke'], uatSpecs),
    [...uatSpecs, '--grep-invert', 'smoke'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--project', 'chromium', 'firefox', '-u', 'changed', '--debug', 'cli'], uatSpecs),
    [...uatSpecs, '--project', 'chromium', 'firefox', '-u', 'changed', '--debug', 'cli'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--add-reporter', 'json', '--shuffle', 'nightly', '--only-changed', 'e2e/fix-invoices'], uatSpecs),
    [...uatSpecs, '--add-reporter', 'json', '--shuffle', 'nightly', '--only-changed', 'e2e/fix-invoices'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--shuffle', '42', '--only-changed', 'HEAD'], uatSpecs),
    [...uatSpecs, '--shuffle', '42', '--only-changed', 'HEAD'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--grep', 'foo.spec.ts'], uatSpecs),
    [...uatSpecs, '--grep', 'foo.spec.ts'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--list', '--', '--stage', 'staging'], uatSpecs),
    [...uatSpecs, '--list', '--', '--stage', 'staging'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--', '--list', '--', '--stage', 'staging'], uatSpecs),
    [...uatSpecs, '--list', '--', '--stage', 'staging'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--', '--', '--stage', 'staging'], uatSpecs),
    [...uatSpecs, '--', '--stage', 'staging'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--', '--list', '--', '--uat'], uatSpecs),
    ['--list', '--', '--uat'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--', '--grep', '--uat'], uatSpecs),
    ['--grep', '--uat'],
  );
  assert.deepEqual(
    selectPlaywrightArgs(['--uat', '--', '--grep', '--uat'], uatSpecs),
    [...uatSpecs, '--grep', '--uat'],
  );
  assert.deepEqual(selectPlaywrightArgs(['--', '--shard=1/4'], uatSpecs), ['--shard=1/4']);
  assert.deepEqual(selectPlaywrightArgs(['--uat', 'e2e/pos-sale.spec.ts:12'], uatSpecs), ['e2e/pos-sale.spec.ts:12']);
  assert.equal(isDiscoveryOnlyArgs(['--shard=1/4', '--list']), true);
  assert.equal(isDiscoveryOnlyArgs(['--grep', '--list']), false);
  assert.equal(isDiscoveryOnlyArgs(['-G', '--list']), false);
  assert.equal(isDiscoveryOnlyArgs(['--', '--list']), false);
  assert.equal(isDiscoveryOnlyArgs(['--project', 'chromium', '--list']), true);
  assert.deepEqual(selectPlaywrightArgs(['--workers=1', '--retries=0'], uatSpecs), ['--workers=1', '--retries=0']);
  assert.deepEqual(selectPlaywrightArgs(['--workers', '1', '-j1', '--retries', '0'], uatSpecs), ['--workers', '1', '-j1', '--retries', '0']);
  assert.deepEqual(selectPlaywrightArgs(['--grep', '--workers=2'], uatSpecs), ['--grep', '--workers=2']);
  assert.throws(() => selectPlaywrightArgs(['--workers=2'], uatSpecs), /requires --workers=1/);
  assert.throws(() => selectPlaywrightArgs(['--workers', '2'], uatSpecs), /requires --workers=1/);
  assert.throws(() => selectPlaywrightArgs(['-j', '2'], uatSpecs), /requires --workers=1/);
  assert.throws(() => selectPlaywrightArgs(['-j2'], uatSpecs), /requires --workers=1/);
  assert.throws(() => selectPlaywrightArgs(['-j50%'], uatSpecs), /requires --workers=1/);
  assert.throws(() => selectPlaywrightArgs(['--retries=1'], uatSpecs), /zero-retry policy/);
  assert.throws(() => selectPlaywrightArgs(['--retries', '2'], uatSpecs), /zero-retry policy/);
});

test('resolvePgTarget isolates worktree DBs/roles, normalizes ports/hosts, reserves base prefix, and rejects conflicts', () => {
  const composeTarget = resolvePgTarget({}, {
    root: '/worktrees/lane-a',
    detectDocker: () => ({ container: 'tezaccount-pg', port: '5432', user: 'tezaccount', password: 'tezaccount_dev_password' }),
  });

  assert.equal(composeTarget.host, '127.0.0.1');
  assert.equal(composeTarget.port, '5432');
  assert.equal(composeTarget.superUser, 'tezaccount');
  assert.equal(composeTarget.password, 'tezaccount_dev_password');
  assert.match(composeTarget.appRole, /^tezaccount_e2e_app_[0-9a-f]{8}$/);
  assert.match(composeTarget.authRole, /^tezaccount_e2e_auth_[0-9a-f]{8}$/);

  assert.equal(canonicalLockHost('localhost'), '127.0.0.1');
  assert.equal(canonicalLockHost('LOCALHOST'), '127.0.0.1');
  assert.equal(canonicalLockHost('Localhost.'), '127.0.0.1');
  assert.equal(canonicalLockHost('127.1'), '127.0.0.1');
  assert.equal(canonicalLockHost('0x7f.1'), '127.0.0.1');
  assert.equal(canonicalLockHost('2130706433'), '127.0.0.1');
  assert.equal(canonicalLockHost('0177.0.0.1'), '127.0.0.1');
  assert.equal(canonicalLockHost('0.0.0.0'), '127.0.0.1');
  assert.equal(canonicalLockHost('[::]'), '127.0.0.1');
  assert.equal(canonicalLockHost('[::1]'), '127.0.0.1');
  assert.equal(canonicalLockHost('[0:0:0:0:0:0:0:1]'), '127.0.0.1');
  assert.equal(canonicalLockHost('[::ffff:127.0.0.1]'), '127.0.0.1');
  assert.equal(canonicalLockHost('[::ffff:0.0.0.0]'), '127.0.0.1');
  assert.equal(canonicalLockHost('[::ffff:127.0.0.2]'), '127.0.0.2');
  assert.equal(canonicalLockHost('[::ffff:192.0.2.10]'), '192.0.2.10');
  assert.equal(canonicalLockHost('[0:0:0:0:0:ffff:c000:020a]'), '192.0.2.10');
  assert.equal(canonicalLockHost('[2001:db8:0:0::1]'), '[2001:db8::1]');
  assert.equal(canonicalLockHost('PG.LOCAL'), 'pg.local');
  assert.equal(
    dbLockKey({ host: '127.1', port: '05432' }, 'tezaccount_e2e_x'),
    dbLockKey({ host: '127.0.0.1', port: '5432' }, 'tezaccount_e2e_x'),
  );
  assert.equal(
    dbLockKey({ host: '[::ffff:127.0.0.2]', port: '5432' }, 'tezaccount_e2e_x'),
    dbLockKey({ host: '127.0.0.2', port: '5432' }, 'tezaccount_e2e_x'),
  );
  assert.equal(
    dbLockKey({ host: '[::ffff:192.0.2.10]', port: '5432' }, 'tezaccount_e2e_x'),
    dbLockKey({ host: '192.0.2.10', port: '5432' }, 'tezaccount_e2e_x'),
  );
  assert.equal(
    roleLockKey({ host: '[::ffff:127.0.0.1]', port: '05432' }, 'tezaccount_e2e_app_1'),
    roleLockKey({ host: 'LOCALHOST', port: '5432' }, 'tezaccount_e2e_app_1'),
  );

  for (const [hostA, hostB] of [['127.0.0.2', '[::ffff:127.0.0.2]'], ['192.0.2.10', '[::ffff:192.0.2.10]']]) {
    const baseT = resolvePgTarget({ E2E_PG_HOST: hostA, E2E_PG_PORT: '5432' }, { root: '/worktrees/v4m', detectDocker: () => null });
    const mappedAppUrl = `postgresql://${baseT.appRole}:${encodeURIComponent(baseT.appPassword)}@${hostB}:5432/${baseT.runDb}`;
    const mappedAuthUrl = `postgresql://${baseT.authRole}:${encodeURIComponent(baseT.authPassword)}@${hostB}:5432/${baseT.runDb}`;

    assert.doesNotThrow(() => resolvePgTarget({
      E2E_PG_HOST: hostA,
      E2E_PG_PORT: '5432',
      E2E_DATABASE_URL: mappedAppUrl,
      E2E_DATABASE_AUTH_URL: mappedAuthUrl,
    }, { root: '/worktrees/v4m', detectDocker: () => null }));
  }

  for (const host of ['127.0.0.1', '127.1', 'LOCALHOST', 'localhost.', '[::1]', '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', 'PG.LOCAL']) {
    const t = resolvePgTarget({ E2E_PG_HOST: host, E2E_PG_PORT: '5432' }, { root: '/worktrees/rt', detectDocker: () => null });
    const roundTrip = resolvePgTarget({
      E2E_PG_HOST: host,
      E2E_PG_PORT: '5432',
      E2E_DATABASE_URL: t.appUrl,
      E2E_DATABASE_AUTH_URL: t.authUrl,
    }, { root: '/worktrees/rt', detectDocker: () => null });

    assert.equal(roundTrip.appUrl, t.appUrl);
    assert.equal(roundTrip.authUrl, t.authUrl);
  }

  for (const altLoopback of ['127.0.0.1', '127.1', 'localhost.', '[::1]', '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]']) {
    const baseLoop = resolvePgTarget({ E2E_PG_HOST: 'LOCALHOST', E2E_PG_PORT: '5432' }, { root: '/worktrees/lb', detectDocker: () => null });
    const altAppUrl = `postgresql://${baseLoop.appRole}:${encodeURIComponent(baseLoop.appPassword)}@${altLoopback}:5432/${baseLoop.runDb}`;
    const altAuthUrl = `postgresql://${baseLoop.authRole}:${encodeURIComponent(baseLoop.authPassword)}@${altLoopback}:5432/${baseLoop.runDb}`;

    assert.doesNotThrow(() => resolvePgTarget({
      E2E_PG_HOST: 'LOCALHOST',
      E2E_PG_PORT: '5432',
      E2E_DATABASE_URL: altAppUrl,
      E2E_DATABASE_AUTH_URL: altAuthUrl,
    }, { root: '/worktrees/lb', detectDocker: () => null }));
  }

  assert.deepEqual(
    parsePgGucList('public, "$user", "weird,schema", "a""b"'),
    ['public', '$user', 'weird,schema', 'a"b'],
  );

  const nativeTarget = resolvePgTarget({ USER: 'macdev' }, { root: '/worktrees/lane-b', detectDocker: () => null });

  assert.equal(nativeTarget.superUser, 'macdev');
  assert.notEqual(composeTarget.baseDb, nativeTarget.baseDb);
  assert.notEqual(composeTarget.runDb, nativeTarget.runDb);
  assert.notEqual(composeTarget.appRole, nativeTarget.appRole);
  assert.notEqual(composeTarget.authRole, nativeTarget.authRole);
  assert.notEqual(composeTarget.e2ePort, nativeTarget.e2ePort);
  assert.ok(Number(composeTarget.e2ePort) >= 4100 && Number(composeTarget.e2ePort) < 5000);
  assert.ok(Number(nativeTarget.e2ePort) >= 4100 && Number(nativeTarget.e2ePort) < 5000);
  assert.equal(resolvePgTarget({ E2E_PORT: '4099' }, { root: '/worktrees/lane-b', detectDocker: () => null }).e2ePort, '4099');

  const mixedTarget = resolvePgTarget({
    E2E_PG_HOST: '127.0.0.1',
    E2E_PG_PORT: '05433',
    DATABASE_ADMIN_URL: 'postgresql://pgadmin:s3cr3t@127.0.0.1:5439/tezaccount_dev',
  }, { root: '/worktrees/lane-c', detectDocker: () => null });

  assert.equal(mixedTarget.port, '5433');
  assert.equal(mixedTarget.superUser, 'pgadmin');
  assert.equal(mixedTarget.password, 's3cr3t');

  const remoteAdminTarget = resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://postgres@pg.internal/tezaccount_ci',
  }, {
    root: '/worktrees/lane-remote',
    detectDocker: () => ({ container: 'corbina-erp-pg', port: '5435', user: 'postgres' }),
  });

  assert.equal(remoteAdminTarget.host, 'pg.internal');
  assert.equal(remoteAdminTarget.port, '5432');
  assert.equal(remoteAdminTarget.superUser, 'postgres');

  const sslAdminTarget = resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://postgres@pg.internal/tezaccount_ci?sslmode=verify-full&connect_timeout=5',
  }, {
    root: '/worktrees/lane-ssl',
    detectDocker: () => null,
  });

  assert.equal(sslAdminTarget.urlQuery, '?sslmode=verify-full&connect_timeout=5');
  assert.ok(sslAdminTarget.appUrl.endsWith('?sslmode=verify-full&connect_timeout=5'));
  assert.ok(sslAdminTarget.authUrl.endsWith('?sslmode=verify-full&connect_timeout=5'));
  assert.doesNotThrow(() => resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://postgres@pg.internal/tezaccount_ci?sslmode=verify-full&connect_timeout=5',
    E2E_DATABASE_URL: sslAdminTarget.appUrl,
    E2E_DATABASE_AUTH_URL: sslAdminTarget.authUrl,
  }, { root: '/worktrees/lane-ssl', detectDocker: () => null }));
  assert.throws(() => resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://postgres@pg.internal/tezaccount_ci?sslmode=verify-full',
    E2E_DATABASE_URL: sslAdminTarget.appUrl.replace('sslmode=verify-full&connect_timeout=5', 'sslmode=disable'),
  }, { root: '/worktrees/lane-ssl', detectDocker: () => null }), /Conflicting E2E_DATABASE_URL/);

  assert.throws(() => resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://pg.internal:bad/db?sslmode=verify-full',
  }, { detectDocker: () => null }), /Invalid DATABASE_ADMIN_URL/);
  assert.throws(() => resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://pg.internal/db?port=5544&sslmode=verify-full',
  }, { detectDocker: () => null }), /target-overriding Postgres query parameter 'port'/);
  assert.throws(() => resolvePgTarget({
    DATABASE_ADMIN_URL: 'postgresql://pg.internal/db?host=other.internal',
  }, { detectDocker: () => null }), /target-overriding Postgres query parameter 'host'/);
  assert.throws(() => resolvePgTarget({ E2E_BASE_DB: 'tezaccount_prod' }, { detectDocker: () => null }), /non-E2E/);
  assert.throws(() => resolvePgTarget({ E2E_BASE_DB: 'tezaccount_e2e_base_a', E2E_DB_NAME: 'tezaccount_e2e_base2' }, { detectDocker: () => null }), /disjoint/);
  assert.throws(() => resolvePgTarget({ E2E_BASE_DB: 'tezaccount_e2e_base_a', E2E_DB_NAME: 'tezaccount_e2e_s_custom' }, { detectDocker: () => null }), /reserved temp prefixes/);
  assert.throws(() => resolvePgTarget({ E2E_BASE_DB: 'tezaccount_e2e_base_a', E2E_DB_NAME: 'tezaccount_e2e_b_custom' }, { detectDocker: () => null }), /reserved temp prefixes/);
  assert.throws(() => resolvePgTarget({ E2E_BASE_DB: `tezaccount_e2e_base_${'a'.repeat(55)}` }, { detectDocker: () => null }), /oversized/);

  const longPrefix = `tezaccount_e2e_base_${'a'.repeat(40)}`;
  const tmpNamesA = tempTemplateDbNames(`${longPrefix}1`, 'tezaccount_e2e_pw_1');
  const tmpNamesB = tempTemplateDbNames(`${longPrefix}2`, 'tezaccount_e2e_pw_2');

  assert.match(tmpNamesA.stageDb, /^tezaccount_e2e_s_[0-9a-f]{32}$/);
  assert.match(tmpNamesA.backupDb, /^tezaccount_e2e_b_[0-9a-f]{32}$/);
  assert.notEqual(tmpNamesA.stageDb, tmpNamesB.stageDb);
  assert.notEqual(tmpNamesA.backupDb, tmpNamesB.backupDb);

  const pollutedEnv = {
    PATH: '/usr/bin',
    PGHOST: 'evil.pg.local',
    PGHOSTADDR: '198.51.100.9',
    PGPORT: '6432',
    PGDATABASE: 'prod_db',
    PGUSER: 'prod_admin',
    PGSERVICE: 'prod',
    PGSERVICEFILE: '/etc/pg_service.conf',
    PGPASSFILE: '/root/.pgpass',
    PGSYSCONFDIR: '/etc/postgresql',
    PGREALM: 'PROD',
    PGOPTIONS: '-c default_transaction_read_only=off',
    PGPASSWORD: 'stale_password',
  };
  const cleanChild = buildE2eChildEnv(pollutedEnv, nativeTarget, null);
  const cleanDirect = sanitizePgChildEnv(pollutedEnv, nativeTarget);

  for (const targetEnv of [cleanChild, cleanDirect]) {
    for (const key of ['PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGSERVICE', 'PGSERVICEFILE', 'PGPASSFILE', 'PGSYSCONFDIR', 'PGREALM', 'PGOPTIONS', 'PGPASSWORD']) {
      assert.equal(key in targetEnv, false, `Expected ${key} stripped from PG child env`);
    }
  }
  assert.throws(() => resolvePgTarget({ E2E_APP_ROLE: 'tezaccount_app' }, { detectDocker: () => null }), /non-E2E or identical role/);
  assert.throws(() => resolvePgTarget({
    E2E_PG_HOST: '127.0.0.1',
    E2E_PG_PORT: '5432',
    E2E_DB_NAME: 'tezaccount_e2e_pw_a',
    E2E_APP_ROLE: 'tezaccount_e2e_app_a',
    E2E_DATABASE_URL: 'postgresql://tezaccount_e2e_app_a:wrong_pw@127.0.0.1:5432/tezaccount_e2e_pw_a',
  }, { detectDocker: () => null }), /Conflicting E2E_DATABASE_URL/);
  assert.throws(() => resolvePgTarget({
    E2E_PG_HOST: '127.0.0.1',
    E2E_PG_PORT: '5432',
    E2E_DB_NAME: 'tezaccount_e2e_pw_a',
    E2E_AUTH_ROLE: 'tezaccount_e2e_auth_a',
    E2E_DATABASE_AUTH_URL: 'postgresql://tezaccount_e2e_auth_a:tezaccount_e2e_auth_dev@127.0.0.1:5432/tezaccount_e2e_other',
  }, { detectDocker: () => null }), /Conflicting E2E_DATABASE_AUTH_URL/);
});

test('computeDbSchemaHash changes on SQL, package, lockfile drizzle version, or role contract updates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tezaccount-hash-'));

  try {
    mkdirSync(join(dir, 'packages/db/src/schema'), { recursive: true });
    mkdirSync(join(dir, 'packages/db/src/sql'), { recursive: true });
    writeFileSync(join(dir, 'packages/db/src/schema/a.schema.ts'), 'export const a = 1;\n');
    writeFileSync(join(dir, 'packages/db/src/sql/rls-and-invariants.sql'), 'SELECT 1;\n');
    writeFileSync(join(dir, 'packages/db/package.json'), '{"dependencies":{"drizzle-orm":"0.45.4"}}\n');
    writeFileSync(join(dir, 'pnpm-lock.yaml'), '  drizzle-kit@0.31.11:\n  react@19.3.1:\n');

    const h1 = computeDbSchemaHash(dir);

    writeFileSync(join(dir, 'pnpm-lock.yaml'), '  drizzle-kit@0.31.11:\n  react@19.4.0:\n');
    assert.equal(computeDbSchemaHash(dir), h1);

    writeFileSync(join(dir, 'packages/db/src/sql/rls-and-invariants.sql'), 'SELECT 2;\n');
    const hSql = computeDbSchemaHash(dir);

    assert.notEqual(hSql, h1);

    writeFileSync(join(dir, 'packages/db/package.json'), '{"dependencies":{"drizzle-orm":"0.46.0"}}\n');
    const hPkg = computeDbSchemaHash(dir);

    assert.notEqual(hPkg, hSql);

    writeFileSync(join(dir, 'pnpm-lock.yaml'), '  drizzle-kit@0.32.0:\n  react@19.4.0:\n');
    const h2 = computeDbSchemaHash(dir);

    assert.notEqual(hPkg, h2);
    assert.notEqual(h2, computeDbSchemaHash(dir, { appRole: 'tezaccount_e2e_alt' }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('withFileLock enforces kernel mutual exclusion across distinct TMPDIR values and verifies tokens', async () => {
  const key = `os-lock-test-${process.pid}-${Date.now()}`;
  const altTmp = mkdtempSync(join(tmpdir(), 'tezaccount-alt-tmp-'));
  let capturedToken = '';

  try {
    await withFileLock(key, async token => {
      capturedToken = token;
      assert.equal(isLockHeldByToken(key, token), true);
      assert.equal(isLockHeldByToken(key, 'wrong-token'), false);
      await assert.rejects(() => withFileLock(key, () => 'contender', 250), /Timed out waiting for OS E2E lock/);

      const childRes = spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `import { lockFilePath, withFileLock } from './e2e/run-e2e-pg.mjs'; console.log(lockFilePath(${JSON.stringify(key)})); await withFileLock(${JSON.stringify(key)}, () => {}, 200);`,
        ],
        { env: { ...process.env, TMPDIR: altTmp }, encoding: 'utf8' },
      );

      assert.notEqual(childRes.status, 0);
      assert.equal(childRes.stdout.trim(), lockFilePath(key));
      assert.match(childRes.stderr, /Timed out waiting for OS E2E lock/);
    }, 5_000);

    assert.equal(isLockHeldByToken(key, capturedToken), false);

    let capturedSignal = null;

    await assert.rejects(() => withFileLock(`${key}-loss`, async (_token, signal, pid) => {
      capturedSignal = signal;
      process.kill(pid, 'SIGKILL');
      await new Promise(() => {});
    }, 5_000), /lost unexpectedly/);
    assert.equal(capturedSignal?.aborted, true);

    await assert.rejects(() => withFileLock(`${key}-sync-loss`, (_token, _signal, pid) => {
      process.kill(pid, 'SIGKILL');
      spawnSync(process.execPath, ['-e', 'const end = Date.now() + 150; while (Date.now() < end) {}']);

      return 'should-not-succeed';
    }, 5_000), /lost unexpectedly/);

    let lockHeldDuringChildDrain = false;
    const childKeyA = `${key}-grp-a`;
    const childKeyB = `${key}-grp-b`;
    let childKeyBToken = '';
    const drainReadyFile = join(altTmp, 'drain-child.ready');
    const drainTermFile = join(altTmp, 'drain-child.term');
    const drainReleaseFile = join(altTmp, 'drain-child.release');

    await assert.rejects(() => withFileLocks([childKeyA, childKeyB], async (tokens, signal, pids) => {
      childKeyBToken = tokens[childKeyB];
      const drainChildCode = [
        'const fs = require("node:fs");',
        'process.on("SIGTERM", () => {',
        `  fs.writeFileSync(${JSON.stringify(drainTermFile)}, "1");`,
        '  const t = setInterval(() => {',
        `    if (fs.existsSync(${JSON.stringify(drainReleaseFile)})) { clearInterval(t); process.exit(0); }`,
        '  }, 15);',
        '});',
        `fs.writeFileSync(${JSON.stringify(drainReadyFile)}, "1");`,
        'setInterval(() => {}, 1000);',
      ].join(' ');
      const childPromise = spawnWithLockSignal(
        process.execPath,
        ['-e', drainChildCode],
        { stdio: 'ignore', killGraceMs: 2_000 },
        signal,
      );

      const readyDeadline = Date.now() + 3_000;

      while (!existsSync(drainReadyFile) && Date.now() < readyDeadline) {
        await new Promise(r => setTimeout(r, 15));
      }

      assert.equal(existsSync(drainReadyFile), true, 'Expected drain child to install SIGTERM handler');
      process.kill(pids[childKeyA], 'SIGKILL');

      const termDeadline = Date.now() + 3_000;

      while (!existsSync(drainTermFile) && Date.now() < termDeadline) {
        await new Promise(r => setTimeout(r, 15));
      }

      assert.equal(existsSync(drainTermFile), true, 'Expected drain child to receive SIGTERM on lock loss');
      lockHeldDuringChildDrain = isLockHeldByToken(childKeyB, tokens[childKeyB]);
      writeFileSync(drainReleaseFile, '1');

      await childPromise;
    }, 5_000), /lost unexpectedly/);
    assert.equal(lockHeldDuringChildDrain, true);
    assert.equal(isLockHeldByToken(childKeyB, childKeyBToken), false);

    const pidFile = join(altTmp, 'grandchild.pid');
    let lockHeldWhileGrandchildAlive = false;
    let grandchildPid = 0;
    let gcBToken = '';

    await assert.rejects(() => withFileLocks([`${key}-gc-a`, `${key}-gc-b`], async (tokens, signal, pids) => {
      gcBToken = tokens[`${key}-gc-b`];
      const gcInner = `const { writeFileSync } = require("node:fs"); process.on("SIGTERM", () => {}); writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`;
      const leaderCode = [
        'const { spawn } = require("node:child_process");',
        `spawn(process.execPath, ["-e", ${JSON.stringify(gcInner)}], { stdio: "inherit" });`,
        'process.on("SIGTERM", () => process.exit(0));',
        'setInterval(() => {}, 1000);',
      ].join(' ');
      const childPromise = spawnWithLockSignal(
        process.execPath,
        ['-e', leaderCode],
        { stdio: 'ignore', killGraceMs: 300 },
        signal,
      );

      const deadline = Date.now() + 3_000;

      while (!existsSync(pidFile) && Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 20));
      }

      grandchildPid = Number(readFileSync(pidFile, 'utf8').trim());
      process.kill(pids[`${key}-gc-a`], 'SIGKILL');
      setTimeout(() => {
        let alive = true;

        try {
          process.kill(grandchildPid, 0);
        } catch {
          alive = false;
        }

        lockHeldWhileGrandchildAlive = alive && isLockHeldByToken(`${key}-gc-b`, tokens[`${key}-gc-b`]);
      }, 120);
      await childPromise;
    }, 5_000), /lost unexpectedly/);
    assert.ok(grandchildPid > 0);
    assert.equal(lockHeldWhileGrandchildAlive, true);
    assert.equal(isLockHeldByToken(`${key}-gc-b`, gcBToken), false);

    let grandchildStillAlive = true;

    try {
      process.kill(grandchildPid, 0);
    } catch {
      grandchildStillAlive = false;
    }

    assert.equal(grandchildStillAlive, false);

    const detachedPidFile = join(altTmp, 'detached-gc.pid');
    let detachedGcPid = 0;

    try {
      await withFileLock(`${key}-detached-gc`, async (_token, signal) => {
        const detachedInner = `const { writeFileSync } = require("node:fs"); process.on("SIGTERM", () => {}); writeFileSync(${JSON.stringify(detachedPidFile)}, String(process.pid)); setInterval(() => {}, 1000);`;
        const detachedLeader = [
          'const { spawn } = require("node:child_process");',
          `const gc = spawn(process.execPath, ["-e", ${JSON.stringify(detachedInner)}], { detached: true, stdio: "ignore" });`,
          'gc.unref();',
          'const wait = setInterval(() => {',
          `  if (require("node:fs").existsSync(${JSON.stringify(detachedPidFile)})) { clearInterval(wait); process.exit(0); }`,
          '}, 20);',
        ].join(' ');

        await spawnWithLockSignal(
          process.execPath,
          ['-e', detachedLeader],
          { stdio: 'ignore', killGraceMs: 150 },
          signal,
        );
        detachedGcPid = Number(readFileSync(detachedPidFile, 'utf8').trim());

        let detachedAlive = true;

        try {
          process.kill(detachedGcPid, 0);
        } catch {
          detachedAlive = false;
        }

        assert.equal(detachedAlive, false, 'detached setsid grandchild must be drained before spawnWithLockSignal resolves');
      }, 5_000);
      assert.ok(detachedGcPid > 0);
    } finally {
      if (!detachedGcPid && existsSync(detachedPidFile)) {
        detachedGcPid = Number(readFileSync(detachedPidFile, 'utf8').trim());
      }

      if (detachedGcPid > 0) {
        try {
          process.kill(detachedGcPid, 'SIGKILL');
        } catch {
          /* Already exited */
        }
      }
    }

    const waitAbort = new AbortController();

    await withFileLock(`${key}-ext-wait`, async () => {
      setTimeout(() => waitAbort.abort(new Error('cancelled while waiting')), 100);
      await assert.rejects(
        () => withFileLocks([`${key}-ext-wait`], () => 'never', 5_000, waitAbort.signal),
        /cancelled while waiting/,
      );
    }, 5_000);

    const fakeBin = join(altTmp, 'fake-bin');
    const isoE2eDir = join(altTmp, 'e2e');
    const isoRunnerScript = join(isoE2eDir, 'run-e2e.mjs');
    const runnerPidFile = join(altTmp, 'runner-children.txt');

    mkdirSync(fakeBin, { recursive: true });
    mkdirSync(isoE2eDir, { recursive: true });
    copyFileSync('e2e/run-e2e.mjs', isoRunnerScript);
    copyFileSync('e2e/run-e2e-pg.mjs', join(isoE2eDir, 'run-e2e-pg.mjs'));
    writeFileSync(join(isoE2eDir, 'uat-coverage.manifest.json'), JSON.stringify({ uatSpecs: [] }), 'utf8');
    writeFileSync(join(fakeBin, 'psql'), '#!/usr/bin/env bash\nexit 0\n', 'utf8');
    chmodSync(join(fakeBin, 'psql'), 0o755);
    writeFileSync(
      join(fakeBin, 'pnpm'),
      [
        '#!/usr/bin/env bash',
        'if [[ "${1:-}" == "--version" ]]; then echo "10.0.0"; exit 0; fi',
        `${JSON.stringify(process.execPath)} -e 'const { spawn } = require("node:child_process"); const { writeFileSync } = require("node:fs"); const gc = spawn(process.execPath, ["-e", "process.on(\\"SIGTERM\\", () => setTimeout(() => process.exit(0), 150)); setInterval(() => {}, 1000);"], { stdio: "inherit" }); writeFileSync(${JSON.stringify(runnerPidFile)}, process.pid + ":" + gc.pid); process.on("SIGTERM", () => process.exit(0)); setInterval(() => {}, 1000);'`,
      ].join('\n'),
      'utf8',
    );
    chmodSync(join(fakeBin, 'pnpm'), 0o755);

    const stopDetachedChild = async child => {
      if (child.exitCode !== null || child.signalCode !== null) {
        return;
      }

      const closed = new Promise(resolveClose => {
        child.once('close', () => resolveClose());
      });

      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          /* Already exited */
        }
      }

      await closed;
    };

    const runnerPort = String(5100 + (process.pid % 500));
    const runnerChild = spawn(process.execPath, [isoRunnerScript], {
      detached: true,
      env: {
        ...process.env,
        PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
        E2E_PORT: runnerPort,
        E2E_SKIP_BUILD: '0',
        E2E_PG_HOST: '127.0.0.1',
        E2E_PG_PORT: '5432',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      let runnerStderr = '';

      runnerChild.stderr.setEncoding('utf8');
      runnerChild.stderr.on('data', chunk => {
        runnerStderr += chunk;
      });

      const runnerDeadline = Date.now() + 5_000;

      while (!existsSync(runnerPidFile) && Date.now() < runnerDeadline) {
        await new Promise(r => setTimeout(r, 25));
      }

      assert.equal(existsSync(runnerPidFile), true, `Expected fake pnpm to start; stderr=${runnerStderr}`);

      const [fakeLeaderPid, fakeGrandchildPid] = readFileSync(runnerPidFile, 'utf8').trim().split(':').map(Number);

      process.kill(-runnerChild.pid, 'SIGTERM');

      const runnerExitCode = await new Promise(resolveExit => {
        runnerChild.once('close', code => resolveExit(code));
      });

      assert.equal(runnerExitCode, 143);
      assert.match(runnerStderr, /Interrupted by SIGTERM/);
      assert.doesNotMatch(runnerStderr, /lost unexpectedly/);

      for (const pid of [fakeLeaderPid, fakeGrandchildPid]) {
        let alive = true;

        try {
          process.kill(pid, 0);
        } catch {
          alive = false;
        }

        assert.equal(alive, false, `Detached descendant ${pid} must exit before run-e2e terminates`);
      }

      await withFileLock(`port:${runnerPort}`, () => 'acquired-immediately', 1_000);
    } finally {
      await stopDetachedChild(runnerChild);
    }

    rmSync(runnerPidFile, { force: true });
    const hupChild = spawn(process.execPath, [isoRunnerScript], {
      detached: true,
      env: {
        ...process.env,
        PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
        E2E_PORT: runnerPort,
        E2E_SKIP_BUILD: '0',
        E2E_PG_HOST: '127.0.0.1',
        E2E_PG_PORT: '5432',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      let hupStderr = '';

      hupChild.stderr.setEncoding('utf8');
      hupChild.stderr.on('data', chunk => {
        hupStderr += chunk;
      });

      const hupDeadline = Date.now() + 5_000;

      while (!existsSync(runnerPidFile) && Date.now() < hupDeadline) {
        await new Promise(r => setTimeout(r, 25));
      }

      assert.equal(existsSync(runnerPidFile), true, `Expected fake pnpm to start for SIGHUP; stderr=${hupStderr}`);
      process.kill(-hupChild.pid, 'SIGHUP');

      const hupExitCode = await new Promise(resolveExit => {
        hupChild.once('close', code => resolveExit(code));
      });

      assert.equal(hupExitCode, 129);
      assert.match(hupStderr, /Interrupted by SIGHUP/);
      assert.doesNotMatch(hupStderr, /lost unexpectedly/);
      await withFileLock(`port:${runnerPort}`, () => 'acquired-after-sighup', 1_000);
    } finally {
      await stopDetachedChild(hupChild);
    }

    const sigkillKey = `${key}-abrupt-death`;
    const sigkillPidFile = join(altTmp, 'sigkill-gc.pid');
    const abruptParent = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        [
          `import { writeFileSync } from 'node:fs';`,
          `import { withFileLock, spawnWithLockSignal } from ${JSON.stringify(join(process.cwd(), 'e2e/run-e2e.mjs'))};`,
          `await withFileLock(${JSON.stringify(sigkillKey)}, async (_t, signal) => {`,
          `  const gcScript = "const { writeFileSync } = require('node:fs'); process.on('SIGTERM', () => {}); writeFileSync(" + ${JSON.stringify(JSON.stringify(sigkillPidFile))} + ", String(process.pid)); setInterval(() => {}, 1000);";`,
          `  await spawnWithLockSignal(process.execPath, ['-e', gcScript], { stdio: 'ignore' }, signal);`,
          `}, 5000);`,
        ].join(' '),
      ],
      {
        detached: true,
        env: { ...process.env, E2E_SUPERVISOR_GRACE_MS: '250' },
        stdio: 'ignore',
      },
    );

    try {
      const skDeadline = Date.now() + 5_000;

      while (!existsSync(sigkillPidFile) && Date.now() < skDeadline) {
        await new Promise(r => setTimeout(r, 25));
      }

      assert.equal(existsSync(sigkillPidFile), true, 'Expected detached grandchild under abrupt-death parent');
      const sigkillGcPid = Number(readFileSync(sigkillPidFile, 'utf8').trim());

      process.kill(abruptParent.pid, 'SIGKILL');
      await new Promise(resolveClose => abruptParent.once('close', () => resolveClose()));

      await assert.rejects(() => withFileLock(sigkillKey, () => 'too-early', 80), /Timed out waiting for OS E2E lock/);
      await withFileLock(sigkillKey, () => 'acquired-after-supervisor-drain', 4_000);

      let gcAlive = true;

      try {
        process.kill(sigkillGcPid, 0);
      } catch {
        gcAlive = false;
      }

      assert.equal(gcAlive, false, 'Supervisor must terminate detached grandchild before releasing OS lock on parent SIGKILL');
    } finally {
      await stopDetachedChild(abruptParent);
    }

    const rogueServer = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });

    await new Promise(resolveListen => rogueServer.listen(0, '127.0.0.1', resolveListen));

    try {
      const roguePort = String(rogueServer.address().port);

      await assert.rejects(
        () => startManagedE2eServer(process.env, { e2ePort: roguePort }, new AbortController().signal, { readyTimeoutMs: 1_000 }),
        /already used/,
      );
    } finally {
      await new Promise(resolveClose => rogueServer.close(resolveClose));
    }

    const crashingServerScript = join(altTmp, 'crashing-server.mjs');

    writeFileSync(
      crashingServerScript,
      [
        "import { createServer } from 'node:http';",
        'const srv = createServer((_req, res) => {',
        "  res.writeHead(200, { 'content-type': 'application/json', 'x-tezaccount-revision': process.env.RELEASE_SHA || '' });",
        '  res.end(\'{"ok":true}\');',
        '});',
        "srv.listen(Number(process.env.E2E_PORT), '127.0.0.1', () => {",
        '  setTimeout(() => process.exit(42), 350);',
        '});',
      ].join('\n'),
      'utf8',
    );

    const crashPort = String(5600 + (process.pid % 400));
    const managed = await startManagedE2eServer(
      { ...process.env, E2E_PORT: crashPort },
      { e2ePort: crashPort },
      new AbortController().signal,
      { serverScript: crashingServerScript, readyTimeoutMs: 5_000 },
    );

    try {
      await assert.rejects(
        () => spawnWithLockSignal(
          process.execPath,
          ['-e', 'setInterval(() => {}, 1000)'],
          { stdio: 'ignore' },
          managed.signal,
        ),
        /Managed E2E server exited unexpectedly/,
      );
    } finally {
      await managed.stop();
    }

    const failKey = `${key}-containment-fail`;
    let leakedLockPid = 0;
    let leakedLockToken = '';

    try {
      await assert.rejects(() => withFileLock(failKey, async (token, signal, pid) => {
        leakedLockPid = pid;
        leakedLockToken = token;
        await spawnWithLockSignal(
          process.execPath,
          ['-e', 'process.exit(0)'],
          { stdio: 'ignore', killGraceMs: 40, drainDeadlineMs: 120, isGroupAlive: () => true },
          signal,
        );
      }, 5_000), /containment failure:.*remained alive after containment deadline/i);

      assert.equal(isLockHeldByToken(failKey, leakedLockToken), true);
    } finally {
      if (leakedLockPid > 0) {
        try {
          process.kill(leakedLockPid, 'SIGKILL');
        } catch {
          /* Already stopped */
        }
      }
    }

    const noHangKey = `${key}-containment-nohang`;
    const noHangPidFile = join(altTmp, 'nohang-lock.pid');
    const noHangRes = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        [
          `import { writeFileSync } from 'node:fs';`,
          `import { withFileLock, spawnWithLockSignal } from ${JSON.stringify(join(process.cwd(), 'e2e/run-e2e.mjs'))};`,
          `await withFileLock(${JSON.stringify(noHangKey)}, async (_t, signal, pid) => {`,
          `  writeFileSync(${JSON.stringify(noHangPidFile)}, String(pid));`,
          `  await spawnWithLockSignal(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore', killGraceMs: 40, drainDeadlineMs: 100, isGroupAlive: () => true }, signal);`,
          `}, 5000);`,
        ].join(' '),
      ],
      { encoding: 'utf8', timeout: 5_000 },
    );

    try {
      assert.notEqual(noHangRes.status, 0);
      assert.equal(noHangRes.signal, null, 'Node process must exit cleanly on containment failure instead of hanging');
      assert.match(noHangRes.stderr, /containment failure/i);
    } finally {
      if (existsSync(noHangPidFile)) {
        const orphanPid = Number(readFileSync(noHangPidFile, 'utf8').trim());

        if (orphanPid > 0) {
          try {
            process.kill(orphanPid, 'SIGKILL');
          } catch {
            /* Already exited after parent exit */
          }
        }
      }
    }

    const badPsqlBin = join(altTmp, 'bad-psql-bin');

    mkdirSync(badPsqlBin, { recursive: true });
    writeFileSync(
      join(badPsqlBin, 'psql'),
      [
        '#!/usr/bin/env bash',
        'while IFS= read -r line; do',
        '  case "$line" in',
        '    *PG_LOCKED*) echo "PG_LOCKED" ;;',
        '    *PG_PONG*) echo "PG_PONG" ;;',
        '    *PG_RELEASE_OK*) exit 2 ;;',
        '  esac',
        'done',
      ].join('\n'),
      'utf8',
    );
    chmodSync(join(badPsqlBin, 'psql'), 0o755);

    const fakePg = resolvePgTarget({ E2E_PG_HOST: '127.0.0.1', E2E_PG_PORT: '5432' }, { root: altTmp, detectDocker: () => null });

    await assert.rejects(
      () => withPgAdvisoryLocks(
        { ...process.env, PATH: `${badPsqlBin}:${process.env.PATH ?? ''}` },
        fakePg,
        [`db:${fakePg.baseDb}`],
        () => 'ok',
        3_000,
      ),
      /PostgreSQL advisory lock.*(release verification failed|lost unexpectedly)/i,
    );

    const stallPsqlBin = join(altTmp, 'stall-psql-bin');
    const stallPidFile = join(altTmp, 'stall-psql.pid');

    mkdirSync(stallPsqlBin, { recursive: true });
    writeFileSync(
      join(stallPsqlBin, 'psql'),
      [
        '#!/usr/bin/env bash',
        `echo "$$" > ${JSON.stringify(stallPidFile)}`,
        'while IFS= read -r line; do',
        '  case "$line" in',
        '    *PG_LOCKED*) echo "PG_LOCKED" ;;',
        '    *PING*) echo "PING" ;;',
        '    *PG_RELEASE_OK*) sleep 10 ;;',
        '  esac',
        'done',
      ].join('\n'),
      'utf8',
    );
    chmodSync(join(stallPsqlBin, 'psql'), 0o755);

    const stallStart = Date.now();

    try {
      await assert.rejects(
        () => withPgAdvisoryLocks(
          { ...process.env, PATH: `${stallPsqlBin}:${process.env.PATH ?? ''}`, E2E_PG_RELEASE_TIMEOUT_MS: '300' },
          fakePg,
          [`db:${fakePg.baseDb}`],
          () => 'ok',
          3_000,
        ),
        /timed out during release|lost unexpectedly/i,
      );
      assert.ok(Date.now() - stallStart < 2_500, 'Stalled PG release must fail within bounded timeout');
    } finally {
      if (existsSync(stallPidFile)) {
        const stalledPid = Number(readFileSync(stallPidFile, 'utf8').trim());

        if (stalledPid > 0) {
          try {
            process.kill(stalledPid, 'SIGKILL');
          } catch {
            /* Already reaped by helper */
          }
        }
      }
    }

    const corruptJournalPath = templateRecoveryPath(fakePg);

    try {
      writeFileSync(corruptJournalPath, '{corrupt json', 'utf8');
      assert.throws(() => readTemplateRecoveryJournal(fakePg), /Corrupt or unreadable template recovery journal/);
    } finally {
      clearTemplateRecoveryJournal(fakePg);
    }
  } finally {
    rmSync(altTmp, { recursive: true, force: true });
  }
});

test('real PG: ensureTemplateDb preserves shared roles, restores NULL & hashed passwords on rollback, and preserves promoted DB on backup-drop failure', { skip: process.env.RUN_PG_TESTS !== '1' }, async () => {
  const suffix = `${process.pid}_${Date.now().toString(36)}`;
  const pgA = resolvePgTarget({
    ...process.env,
    E2E_BASE_DB: `tezaccount_e2e_base_it_${suffix}`,
    E2E_DB_NAME: `tezaccount_e2e_pw_it_${suffix}`,
    E2E_APP_ROLE: `tezaccount_e2e_app_${suffix}`.slice(0, 48),
    E2E_AUTH_ROLE: `tezaccount_e2e_auth_${suffix}`.slice(0, 48),
    E2E_APP_PASSWORD: 'e2e_password_alpha',
  });
  const pgB = resolvePgTarget({
    ...process.env,
    E2E_BASE_DB: pgA.baseDb,
    E2E_DB_NAME: pgA.runDb,
    E2E_APP_ROLE: pgA.appRole,
    E2E_AUTH_ROLE: pgA.authRole,
    E2E_APP_PASSWORD: 'e2e_password_beta',
  });
  const shimDir = createToolShimsIfNeeded(pgA, process.env);
  const env = {
    ...process.env,
    PATH: shimDir ? `${shimDir}:${process.env.PATH ?? ''}` : process.env.PATH,
    ...(pgA.password ? { PGPASSWORD: pgA.password } : {}),
  };
  let primaryError = null;

  try {
    const sharedRoleSql = "SELECT a.rolname || ':' || COALESCE(a.rolpassword, '') || ':' || COALESCE((SELECT string_agg(x, '|' ORDER BY x) FROM unnest(r.rolconfig) AS x), '') FROM pg_authid a JOIN pg_roles r ON r.oid = a.oid WHERE a.rolname IN ('tezaccount_app', 'tezaccount_auth') ORDER BY a.rolname;";
    const e2eRoleFullSql = `SELECT a.rolname || ':' || a.rolcanlogin || ':' || a.rolsuper || ':' || a.rolcreatedb || ':' || a.rolcreaterole || ':' || a.rolinherit || ':' || a.rolbypassrls || ':' || a.rolreplication || ':' || COALESCE(a.rolpassword, '__NULL__') || ':' || COALESCE((SELECT string_agg(x, '|' ORDER BY x) FROM unnest(r.rolconfig) AS x), '') FROM pg_authid a JOIN pg_roles r ON r.oid = a.oid WHERE a.rolname IN ('${pgA.appRole}', '${pgA.authRole}') ORDER BY a.rolname;`;
    const dbOidSql = `SELECT oid::text FROM pg_database WHERE datname = '${pgA.baseDb}';`;

    await withPgAdvisoryLocks(env, pgA, [`db:${pgA.baseDb}`], async () => {
      await assert.rejects(
        () => withPgAdvisoryLocks(env, pgA, [`db:${pgA.baseDb}`], () => 'contender', 300),
        /Timed out waiting for PostgreSQL advisory lock/,
      );
    }, 5_000);

    const beforeSharedRoles = runPsql(env, pgA, 'postgres', ['-Atc', sharedRoleSql]);

    runPsql(env, pgA, 'postgres', [
      '-c',
      `CREATE ROLE "${pgA.appRole}" NOLOGIN INHERIT CREATEDB CREATEROLE BYPASSRLS PASSWORD NULL NOSUPERUSER;`,
    ]);
    runPsql(env, pgA, 'postgres', [
      '-c',
      `ALTER ROLE "${pgA.appRole}" SET search_path TO public, "$user", "weird,schema";`,
    ]);
    runPsql(env, pgA, 'postgres', [
      '-c',
      `ALTER ROLE "${pgA.appRole}" SET transaction_timeout = '60s';`,
    ]);
    const beforeNullRoleState = runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]);

    await assert.rejects(() => ensureTemplateDb(env, pgA, {
      promoteDb: () => {
        runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" SET search_path TO pg_temp;`]);
        runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" SET work_mem = '16MB';`]);
        throw new Error('simulated promotion failure over mutated search_path and added GUC');
      },
    }), /simulated promotion failure over mutated search_path and added GUC/);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), beforeNullRoleState);

    await assert.rejects(() => ensureTemplateDb(env, pgA, {
      promoteDb: () => {
        runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" RESET search_path;`]);
        throw new Error('simulated promotion failure over removed search_path');
      },
    }), /simulated promotion failure over removed search_path/);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), beforeNullRoleState);

    const first = await ensureTemplateDb(env, pgA);

    assert.equal(first.rebuilt, true);

    const originalOid = runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]);
    const originalE2eRoles = runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]);
    const second = await ensureTemplateDb(env, pgA);

    assert.equal(second.rebuilt, false);
    assert.equal(second.schemaHash, first.schemaHash);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', sharedRoleSql]), beforeSharedRoles);

    await assert.rejects(() => ensureTemplateDb(env, pgB, {
      promoteDb: () => {
        throw new Error('simulated promotion failure with changed password');
      },
    }), /simulated promotion failure with changed password/);

    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), originalOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), originalE2eRoles);

    const { stageDb, backupDb } = tempTemplateDbNames(pgA.baseDb, pgA.runDb);
    const dbExistsSql = name => `SELECT COUNT(*)::text FROM pg_database WHERE datname = '${name}';`;
    let baseLockPid = 0;

    await assert.rejects(() => ensureTemplateDb(env, pgB, {
      onLocksAcquired: pids => {
        baseLockPid = pids[dbLockKey(pgB, pgB.baseDb)];
      },
      promoteDb: async () => {
        process.kill(baseLockPid, 'SIGKILL');
        await new Promise(() => {});
      },
    }), /lost unexpectedly/);

    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), originalOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(stageDb)]), '0');
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(backupDb)]), '0');
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), originalE2eRoles);

    runPsql(env, pgA, 'postgres', ['-c', `ALTER DATABASE "${pgA.baseDb}" RENAME TO "${backupDb}";`]);
    runPsql(env, pgA, 'postgres', ['-c', `CREATE DATABASE "${stageDb}";`]);

    const healed = await ensureTemplateDb(env, pgA);

    assert.equal(healed.rebuilt, false);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), originalOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(stageDb)]), '0');
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(backupDb)]), '0');

    let capturedBackup = '';

    await assert.rejects(() => ensureTemplateDb(env, pgB, {
      dropBackupDb: backupDb => {
        capturedBackup = backupDb;
        throw new Error('simulated post-promotion backup drop failure');
      },
    }), /simulated post-promotion backup drop failure/);

    assert.notEqual(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), originalOid);
    assert.notEqual(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), originalE2eRoles);

    if (capturedBackup) {
      runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${capturedBackup}" WITH (FORCE);`]);
    }

    const postPromotedCache = await ensureTemplateDb(env, pgB);

    assert.equal(postPromotedCache.rebuilt, false);

    runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" NOLOGIN;`]);
    const preCommitOid = runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]);
    let commitLockPid = 0;

    await assert.rejects(() => ensureTemplateDb(env, pgA, {
      onLocksAcquired: pids => {
        commitLockPid = pids[dbLockKey(pgA, pgA.baseDb)];
      },
      promoteDb: async (sDb, targetBaseDb) => {
        runPsql(env, pgA, 'postgres', ['-c', `ALTER DATABASE "${sDb}" RENAME TO "${targetBaseDb}";`]);
        process.kill(commitLockPid, 'SIGKILL');
        await new Promise(() => {});
      },
    }), /lost unexpectedly/);

    assert.notEqual(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), preCommitOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(stageDb)]), '0');
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(backupDb)]), '0');
    assert.match(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), new RegExp(`${pgA.appRole}:true:`));

    const postCommittedCache = await ensureTemplateDb(env, pgA);

    assert.equal(postCommittedCache.rebuilt, false);

    runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" BYPASSRLS;`]);
    const bypassRebuilt = await ensureTemplateDb(env, pgA);

    assert.equal(bypassRebuilt.rebuilt, true);
    assert.equal(
      runPsql(env, pgA, 'postgres', ['-Atc', `SELECT rolbypassrls::text FROM pg_roles WHERE rolname = '${pgA.appRole}';`]),
      'false',
    );

    const cancelAbort = new AbortController();
    const preCancelOid = runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]);
    const preCancelRoles = runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]);

    await assert.rejects(() => ensureTemplateDb(env, pgB, {
      signal: cancelAbort.signal,
      promoteDb: async () => {
        cancelAbort.abort(new Error('simulated user SIGINT'));
        await new Promise(() => {});
      },
    }), /simulated user SIGINT/);

    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), preCancelOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), preCancelRoles);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(stageDb)]), '0');
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(backupDb)]), '0');

    runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" NOLOGIN;`]);
    const preDropConnOid = runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]);

    await assert.rejects(() => ensureTemplateDb(env, pgA, {
      promoteDb: (sDb, targetBaseDb) => {
        runPsql(env, pgA, 'postgres', ['-c', `ALTER DATABASE "${sDb}" RENAME TO "${targetBaseDb}";`]);
        throw new Error('simulated connection drop after rename committed');
      },
    }), /simulated connection drop after rename committed/);

    assert.notEqual(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), preDropConnOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(stageDb)]), '0');
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(backupDb)]), '0');
    assert.match(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), new RegExp(`${pgA.appRole}:true:`));
    assert.equal((await ensureTemplateDb(env, pgA)).rebuilt, false);

    runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${pgA.baseDb}" WITH (FORCE);`]);
    runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" NOLOGIN;`]);
    let supersedeLockPid = 0;
    let runnerBOid = '';
    let runnerBRoles = '';

    await assert.rejects(() => ensureTemplateDb(env, pgA, {
      onLocksAcquired: pids => {
        supersedeLockPid = pids[dbLockKey(pgA, pgA.baseDb)];
      },
      promoteDb: async (sDb) => {
        runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${sDb}" WITH (FORCE);`]);
        runPsql(env, pgA, 'postgres', ['-c', `CREATE DATABASE "${pgA.baseDb}";`]);
        runPsql(env, pgA, 'postgres', ['-c', `ALTER ROLE "${pgA.appRole}" LOGIN PASSWORD '${pgB.appPassword}';`]);
        runnerBOid = runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]);
        runnerBRoles = runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]);
        process.kill(supersedeLockPid, 'SIGKILL');
        await new Promise(() => {});
      },
    }), /lost unexpectedly/);

    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbOidSql]), runnerBOid);
    assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', e2eRoleFullSql]), runnerBRoles);

    const clusterId = runPsql(env, pgA, 'postgres', ['-Atc', 'SELECT system_identifier::text FROM pg_control_system();']);
    const pgAltRoles = resolvePgTarget({
      ...process.env,
      E2E_BASE_DB: pgA.baseDb,
      E2E_DB_NAME: pgA.runDb,
      E2E_APP_ROLE: `tezaccount_e2e_app_alt_${suffix}`.slice(0, 48),
      E2E_AUTH_ROLE: `tezaccount_e2e_auth_alt_${suffix}`.slice(0, 48),
      E2E_APP_PASSWORD: 'e2e_password_gamma',
    });

    try {
      runPsql(env, pgA, 'postgres', ['-c', `CREATE ROLE "${pgAltRoles.appRole}" LOGIN PASSWORD 'gamma_keep';`]);
      runPsql(env, pgA, 'postgres', ['-c', `CREATE ROLE "${pgAltRoles.authRole}" LOGIN PASSWORD 'gamma_auth_keep';`]);
      writeTemplateRecoveryJournal(pgA, {
        clusterId,
        appRole: pgA.appRole,
        authRole: pgA.authRole,
        stageDb,
        backupDb,
        prevBaseOid: runnerBOid,
        stageOid: '999999999',
        prevRoleState: [
          { name: pgA.appRole, existed: false },
          { name: pgA.authRole, existed: false },
        ],
      });

      await assert.rejects(
        () => ensureTemplateDb(env, pgAltRoles),
        /Incompatible template recovery role context/,
      );
      assert.equal(
        runPsql(env, pgA, 'postgres', ['-Atc', `SELECT COUNT(*)::text FROM pg_roles WHERE rolname IN ('${pgAltRoles.appRole}', '${pgAltRoles.authRole}');`]),
        '2',
      );
    } finally {
      clearTemplateRecoveryJournal(pgA);
      runPsql(env, pgA, 'postgres', ['-c', `DROP ROLE IF EXISTS "${pgAltRoles.appRole}";`]);
      runPsql(env, pgA, 'postgres', ['-c', `DROP ROLE IF EXISTS "${pgAltRoles.authRole}";`]);
    }

    try {
      runPsql(env, pgA, 'postgres', ['-c', `CREATE DATABASE "${stageDb}";`]);
      runPsql(env, pgA, 'postgres', ['-c', `CREATE DATABASE "${backupDb}";`]);
      const conflictStageOid = runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${stageDb}';`]);
      const conflictBackupOid = runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${backupDb}';`]);

      writeTemplateRecoveryJournal(pgA, {
        clusterId,
        appRole: pgA.appRole,
        authRole: pgA.authRole,
        stageDb,
        backupDb,
        prevBaseOid: '111111111',
        stageOid: '222222222',
        prevRoleState: [
          { name: pgA.appRole, existed: true },
          { name: pgA.authRole, existed: true },
        ],
      });

      await assert.rejects(
        () => ensureTemplateDb(env, pgA),
        /conflicting (stage|backup) DB OID/,
      );
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${stageDb}';`]), conflictStageOid);
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${backupDb}';`]), conflictBackupOid);

      writeFileSync(templateRecoveryPath(pgA), '{malformed journal', 'utf8');
      await assert.rejects(() => ensureTemplateDb(env, pgA), /Corrupt or unreadable template recovery journal/);
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${stageDb}';`]), conflictStageOid);
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${backupDb}';`]), conflictBackupOid);
    } finally {
      clearTemplateRecoveryJournal(pgA);
      runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${stageDb}" WITH (FORCE);`]);
      runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${backupDb}" WITH (FORCE);`]);
    }

    const sharedAppRole = `tezaccount_e2e_app_sh_${suffix}`.slice(0, 48);
    const sharedAuthRole = `tezaccount_e2e_auth_sh_${suffix}`.slice(0, 48);
    const pgSharedA = resolvePgTarget({
      ...process.env,
      E2E_BASE_DB: `tezaccount_e2e_base_sha_${suffix}`.slice(0, 56),
      E2E_DB_NAME: `tezaccount_e2e_pw_sha_${suffix}`.slice(0, 56),
      E2E_APP_ROLE: sharedAppRole,
      E2E_AUTH_ROLE: sharedAuthRole,
      E2E_APP_PASSWORD: 'shared_password_a',
    });
    const pgSharedB = resolvePgTarget({
      ...process.env,
      E2E_BASE_DB: `tezaccount_e2e_base_shb_${suffix}`.slice(0, 56),
      E2E_DB_NAME: `tezaccount_e2e_pw_shb_${suffix}`.slice(0, 56),
      E2E_APP_ROLE: sharedAppRole,
      E2E_AUTH_ROLE: sharedAuthRole,
      E2E_APP_PASSWORD: 'shared_password_b',
    });
    const sharedNamesA = tempTemplateDbNames(pgSharedA.baseDb, pgSharedA.runDb);

    try {
      const builtB = await ensureTemplateDb(env, pgSharedB);

      assert.equal(builtB.rebuilt, true);
      const bRoleStateSql = `SELECT a.rolname || ':' || COALESCE(a.rolpassword, '') || ':' || COALESCE(pg_catalog.shobj_description(a.oid, 'pg_authid'), '') FROM pg_authid a WHERE a.rolname IN ('${sharedAppRole}', '${sharedAuthRole}') ORDER BY a.rolname;`;
      const bRoleState = runPsql(env, pgA, 'postgres', ['-Atc', bRoleStateSql]);
      const bAppPassHash = runPsql(env, pgA, 'postgres', ['-Atc', `SELECT COALESCE(rolpassword, '') FROM pg_authid WHERE rolname = '${sharedAppRole}';`]);

      assert.ok(bRoleState.includes('tezaccount-e2e-role-committed:'));
      runPsql(env, pgA, 'postgres', ['-c', `CREATE DATABASE "${sharedNamesA.stageDb}";`]);
      const staleStageOid = runPsql(env, pgA, 'postgres', ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${sharedNamesA.stageDb}';`]);

      writeTemplateRecoveryJournal(pgSharedA, {
        clusterId,
        prepId: 'stale_prep_a',
        appRole: sharedAppRole,
        authRole: sharedAuthRole,
        stageDb: sharedNamesA.stageDb,
        backupDb: sharedNamesA.backupDb,
        prevBaseOid: '',
        stageOid: staleStageOid,
        prevRoleState: {},
      });

      await assert.rejects(
        () => ensureTemplateDb(env, pgSharedA, {
          execPush: () => {
            throw new Error('stop after recovery check');
          },
        }),
        /stop after recovery check/,
      );
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', dbExistsSql(sharedNamesA.stageDb)]), '0');
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', `SELECT COALESCE(rolpassword, '') FROM pg_authid WHERE rolname = '${sharedAppRole}';`]), bAppPassHash);
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', bRoleStateSql]), bRoleState);

      writeTemplateRecoveryJournal(pgSharedA, {
        clusterId,
        prepId: 'stale_prep_a_obsolete_pw',
        appRole: sharedAppRole,
        authRole: sharedAuthRole,
        stageDb: sharedNamesA.stageDb,
        backupDb: sharedNamesA.backupDb,
        prevBaseOid: '',
        stageOid: '',
        prevRoleState: {
          [sharedAppRole]: {
            rolname: sharedAppRole,
            rolpassword: 'obsolete_password_from_a',
            rolcanlogin: true,
            rolsuper: false,
            rolcreatedb: false,
            rolcreaterole: false,
            rolinherit: false,
            rolbypassrls: false,
            rolreplication: false,
            rolconfig: [],
            memberships: [],
          },
        },
      });

      await assert.rejects(
        () => ensureTemplateDb(env, pgSharedA, {
          execPush: () => {
            throw new Error('stop after obsolete pw recovery check');
          },
        }),
        /stop after obsolete pw recovery check/,
      );
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', `SELECT COALESCE(rolpassword, '') FROM pg_authid WHERE rolname = '${sharedAppRole}';`]), bAppPassHash);
      assert.equal(runPsql(env, pgA, 'postgres', ['-Atc', bRoleStateSql]), bRoleState);
    } finally {
      clearTemplateRecoveryJournal(pgSharedA);
      clearTemplateRecoveryJournal(pgSharedB);
      runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${sharedNamesA.stageDb}" WITH (FORCE);`]);
      runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${pgSharedA.baseDb}" WITH (FORCE);`]);
      runPsql(env, pgA, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${pgSharedB.baseDb}" WITH (FORCE);`]);
      runPsql(env, pgA, 'postgres', ['-c', `DROP ROLE IF EXISTS "${sharedAppRole}";`]);
      runPsql(env, pgA, 'postgres', ['-c', `DROP ROLE IF EXISTS "${sharedAuthRole}";`]);
    }
  } catch (err) {
    primaryError = err;
    throw err;
  } finally {
    const cleanupErrors = [];

    for (const sql of [
      `DROP DATABASE IF EXISTS "${pgA.baseDb}" WITH (FORCE);`,
      `DROP ROLE IF EXISTS "${pgA.appRole}";`,
      `DROP ROLE IF EXISTS "${pgA.authRole}";`,
    ]) {
      try {
        runPsql(env, pgA, 'postgres', ['-c', sql]);
      } catch (err) {
        cleanupErrors.push(err instanceof Error ? err.message : String(err));
      }
    }

    if (shimDir) {
      try {
        rmSync(shimDir, { recursive: true, force: true });
      } catch (err) {
        cleanupErrors.push(err instanceof Error ? err.message : String(err));
      }
    }

    if (cleanupErrors.length > 0) {
      const cleanupMsg = `Real-PG test cleanup failed: ${cleanupErrors.join('; ')}`;

      if (primaryError) {
        throw new Error(
          `${primaryError instanceof Error ? primaryError.message : String(primaryError)} (${cleanupMsg})`,
          { cause: primaryError },
        );
      }

      throw new Error(cleanupMsg);
    }
  }
});
