import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  clearTemplateRecoveryJournal,
  combineLockSignals,
  computeDbSchemaHash,
  createToolShimsIfNeeded,
  dbLockKey,
  hasActiveLockHandles,
  readTemplateRecoveryJournal,
  registerLockChildPgid,
  resolvePgTarget,
  roleLockKey,
  sanitizePgChildEnv,
  trackLockCleanup,
  unregisterLockChildPgid,
  withFileLocks,
  withPgAdvisoryLocks,
  writeTemplateRecoveryJournal,
} from './run-e2e-pg.mjs';

export {
  canonicalLockHost,
  computeDbSchemaHash,
  dbLockKey,
  resolvePgTarget,
  roleLockKey,
  sanitizePgChildEnv,
  withFileLock,
  withFileLocks,
  withPgAdvisoryLocks,
} from './run-e2e-pg.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FLAGS_WITH_VALUE = new Set([
  '--add-reporter', '--browser', '-c', '--config', '-g', '--grep', '-G', '--grep-invert',
  '--global-timeout', '-j', '--workers', '--last-failed-file', '--max-failures', '--output',
  '--repeat-each', '--reporter', '--retries', '--run-agents', '--shard', '--test-list',
  '--test-list-invert', '--timeout', '--trace', '--tsconfig', '--ui-host', '--ui-port',
  '--update-source-method',
]);
const OPTIONAL_CHOICE_FLAGS = new Map([
  ['--debug', new Set(['inspector', 'cli'])],
  ['-u', new Set(['all', 'changed', 'missing', 'none', 'default'])],
  ['--update-snapshots', new Set(['all', 'changed', 'missing', 'none', 'default'])],
]);
const DISCOVERY_FLAGS = new Set(['--list', '--help', '-h', '--version']);
const E2E_ROLE_SQL_GUARD = [
  "SELECT set_config('app.e2e_guard_app', :'app_role', false), set_config('app.e2e_guard_auth', :'auth_role', false);",
  'DO $$ BEGIN',
  "  IF current_setting('app.e2e_guard_app', true) !~ '^tezaccount_e2e_[a-z0-9_]{1,40}$'",
  "     OR current_setting('app.e2e_guard_auth', true) !~ '^tezaccount_e2e_[a-z0-9_]{1,40}$'",
  "     OR current_setting('app.e2e_guard_app', true) = current_setting('app.e2e_guard_auth', true) THEN",
  "    RAISE EXCEPTION 'Refusing non-E2E bootstrap role at SQL boundary';",
  '  END IF;',
  'END $$;',
  '',
].join('\n');

function consumeOptionValueCount(args, index) {
  const arg = args[index];
  const next = args[index + 1];

  if (FLAGS_WITH_VALUE.has(arg)) {
    return next !== undefined ? 1 : 0;
  }

  if (arg === '--project') {
    let consumed = 0;

    while (index + 1 + consumed < args.length && !args[index + 1 + consumed].startsWith('-')) {
      consumed += 1;
    }

    return consumed;
  }

  const optionalChoices = OPTIONAL_CHOICE_FLAGS.get(arg);

  if (optionalChoices) {
    return next !== undefined && optionalChoices.has(next) ? 1 : 0;
  }

  if (arg === '--shuffle' || arg === '--only-changed') {
    return next !== undefined && !next.startsWith('-') ? 1 : 0;
  }

  return 0;
}

function validateSingleWorkerAndZeroRetries(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (arg === '--') {
      break;
    }

    if (arg === '--workers' || arg === '-j') {
      const val = args[i + 1];

      if (val !== '1') {
        throw new Error(`Refusing ${arg} ${val ?? '(missing)'}: E2E runner requires --workers=1 per isolated DB (use --shard=i/n for parallelism)`);
      }

      i += 1;
      continue;
    }

    if (arg.startsWith('--workers=') || arg.startsWith('-j=')) {
      const val = arg.slice(arg.indexOf('=') + 1);

      if (val !== '1') {
        throw new Error(`Refusing ${arg}: E2E runner requires --workers=1 per isolated DB (use --shard=i/n for parallelism)`);
      }

      continue;
    }

    if (arg.startsWith('-j') && arg.length > 2 && arg !== '-j1' && arg !== '-j=1') {
      throw new Error(`Refusing ${arg}: E2E runner requires --workers=1 per isolated DB (use --shard=i/n for parallelism)`);
    }

    if (arg === '--retries') {
      const val = args[i + 1];

      if (val !== '0') {
        throw new Error(`Refusing --retries ${val ?? '(missing)'}: zero-retry policy enforced`);
      }

      i += 1;
      continue;
    }

    if (arg.startsWith('--retries=')) {
      const val = arg.slice('--retries='.length);

      if (val !== '0') {
        throw new Error(`Refusing ${arg}: zero-retry policy enforced`);
      }

      continue;
    }

    i += consumeOptionValueCount(args, i);
  }
}

export function selectPlaywrightArgs(rawArgs, uatSpecs) {
  let isUat = false;
  let idx = 0;

  if (rawArgs[0] === '--uat') {
    isUat = true;
    idx = 1;
  }

  if (rawArgs[idx] === '--') {
    idx += 1;
  }

  const candidateArgs = rawArgs.slice(idx);
  const forwardArgs = [];
  let hasExplicitTarget = false;

  for (let i = 0; i < candidateArgs.length; i += 1) {
    const arg = candidateArgs[i];

    if (arg === '--') {
      forwardArgs.push(...candidateArgs.slice(i));
      break;
    }

    if (arg === '--uat') {
      isUat = true;
      continue;
    }

    const skip = consumeOptionValueCount(candidateArgs, i);

    if (skip > 0) {
      forwardArgs.push(...candidateArgs.slice(i, i + 1 + skip));
      i += skip;
      continue;
    }

    forwardArgs.push(arg);

    if (!arg.startsWith('-')) {
      hasExplicitTarget = true;
    }
  }

  validateSingleWorkerAndZeroRetries(forwardArgs);

  const specs = isUat && !hasExplicitTarget ? uatSpecs : [];

  return [...specs, ...forwardArgs];
}

export function isDiscoveryOnlyArgs(pwArgs) {
  for (let i = 0; i < pwArgs.length; i += 1) {
    const arg = pwArgs[i];

    if (arg === '--') {
      return false;
    }

    const skip = consumeOptionValueCount(pwArgs, i);

    if (skip > 0) {
      i += skip;
      continue;
    }

    if (DISCOVERY_FLAGS.has(arg)) {
      return true;
    }
  }

  return false;
}

function findLiveTreeProcesses(pgid, treeId) {
  if (process.platform === 'win32') {
    return { pids: new Set(), pgrps: new Set() };
  }

  if (existsSync('/proc')) {
    const pids = new Set();
    const pgrps = new Set();
    const needle = treeId ? `E2E_RUN_TREE_ID=${treeId}` : '';

    let entries = [];

    try {
      entries = readdirSync('/proc');
    } catch {
      return { pids, pgrps };
    }

    for (const entry of entries) {
      if (!/^\d+$/.test(entry)) {
        continue;
      }

      const pid = Number(entry);

      if (pid === process.pid) {
        continue;
      }

      let pgrp = 0;

      try {
        const statText = readFileSync(`/proc/${pid}/stat`, 'utf8');
        const rp = statText.lastIndexOf(')');

        if (rp < 0) {
          continue;
        }

        const fields = statText.slice(rp + 2).trim().split(/\s+/);

        if (fields.length < 3 || fields[0] === 'Z') {
          continue;
        }

        pgrp = Number(fields[2]);
      } catch {
        continue;
      }

      let matched = Boolean(pgid && pgid > 1 && pgrp === pgid);

      if (!matched && needle) {
        try {
          const envVars = readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');

          matched = envVars.includes(needle);
        } catch {
          /* Process exited or unreadable */
        }
      }

      if (matched) {
        pids.add(pid);

        if (pgrp > 1) {
          pgrps.add(pgrp);
        }
      }
    }

    return { pids, pgrps };
  }

  if (process.platform !== 'linux') {
    const psRes = spawnSync('ps', ['axeww', '-o', 'pid=,pgid=,stat=,command='], {
      encoding: 'utf8',
      timeout: 2_000,
    });

    if (psRes.status === 0 && typeof psRes.stdout === 'string') {
      const pids = new Set();
      const pgrps = new Set();
      const needle = treeId ? `E2E_RUN_TREE_ID=${treeId}` : '';

      for (const line of psRes.stdout.split('\n')) {
        const trimmed = line.trim();

        if (!trimmed) {
          continue;
        }

        const m = /^(\d+)\s+(\d+)\s+(\S+)(?:\s+(.*))?$/.exec(trimmed);

        if (!m) {
          continue;
        }

        const pid = Number(m[1]);
        const pgrp = Number(m[2]);
        const stat = m[3];
        const rest = m[4] ?? '';

        if (pid === process.pid || stat.includes('Z')) {
          continue;
        }

        const matched = (pgid && pgid > 1 && pgrp === pgid)
          || (needle && rest.split(/\s+/).includes(needle));

        if (matched) {
          pids.add(pid);

          if (pgrp > 1) {
            pgrps.add(pgrp);
          }
        }
      }

      return { pids, pgrps };
    }
  }

  if (!pgid || pgid <= 1) {
    return { pids: new Set(), pgrps: new Set() };
  }

  try {
    process.kill(-pgid, 0);

    return { pids: new Set(), pgrps: new Set([pgid]) };
  } catch (err) {
    return err && err.code === 'EPERM'
      ? { pids: new Set(), pgrps: new Set([pgid]) }
      : { pids: new Set(), pgrps: new Set() };
  }
}

function killProcessTree(child, pgid, treeId, sig) {
  const { pids, pgrps } = findLiveTreeProcesses(pgid, treeId);

  if (pgid && pgid > 1) {
    pgrps.add(pgid);
  }

  if (process.platform !== 'win32') {
    for (const g of pgrps) {
      try {
        process.kill(-g, sig);
      } catch {
        /* Already exited */
      }
    }

    for (const p of pids) {
      try {
        process.kill(p, sig);
      } catch {
        /* Already exited */
      }
    }
  }

  try {
    child.kill(sig);
  } catch {
    /* Already exited */
  }
}

function isProcessGroupAlive(pgid, treeId = '') {
  if (process.platform === 'win32' || (!pgid && !treeId)) {
    return false;
  }

  const { pids, pgrps } = findLiveTreeProcesses(pgid, treeId);

  return pids.size > 0 || pgrps.size > 0;
}

function delayMs(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}

function normalizeSpawnStdio(rawStdio) {
  if (Array.isArray(rawStdio)) {
    return [...rawStdio];
  }

  if (rawStdio === 'ignore') {
    return ['ignore', 'ignore', 'ignore'];
  }

  if (rawStdio === 'pipe') {
    return ['pipe', 'pipe', 'pipe'];
  }

  return ['inherit', 'inherit', 'inherit'];
}

function runManagedChild(cmd, args, opts = {}, signal = null) {
  if (signal?.aborted) {
    return Promise.reject(signal.reason);
  }

  const {
    killGraceMs = 5_000,
    drainDeadlineMs = killGraceMs + 10_000,
    abortSignalName = 'SIGTERM',
    input,
    captureOutput = false,
    isGroupAlive = isProcessGroupAlive,
    ...spawnOpts
  } = opts;
  const useGroup = process.platform !== 'win32';
  const treeId = useGroup ? `tez_tree_${process.pid}_${randomBytes(6).toString('hex')}` : '';
  const baseStdio = spawnOpts.stdio ?? (captureOutput
    ? [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe']
    : 'inherit');
  const useBarrier = useGroup && hasActiveLockHandles(signal);
  const spawnStdio = useBarrier ? [...normalizeSpawnStdio(baseStdio), 'pipe'] : baseStdio;
  const spawnCmd = useBarrier ? '/bin/sh' : cmd;
  const spawnArgs = useBarrier
    ? ['-c', 'IFS= read -r _ <&3 && exec 3<&- && exec "$@"', '_', cmd, ...args]
    : args;
  const childEnv = { ...(spawnOpts.env ?? process.env), ...(treeId ? { E2E_RUN_TREE_ID: treeId } : {}) };
  const child = spawn(spawnCmd, spawnArgs, {
    cwd: ROOT,
    ...spawnOpts,
    env: childEnv,
    stdio: spawnStdio,
    detached: useGroup,
  });

  child.stdin?.on('error', () => {});

  const barrierStream = useBarrier ? child.stdio[3] : null;

  barrierStream?.on('error', () => {});

  const pgid = useGroup ? child.pid : null;

  if (pgid) {
    const watchAck = registerLockChildPgid(signal, pgid, treeId);

    if (barrierStream) {
      watchAck.then(() => {
        try {
          if (signal?.aborted || abortAt > 0) {
            barrierStream.end();
          } else {
            barrierStream.end('go\n');
          }
        } catch {
          /* Barrier already closed */
        }
      });
    }
  } else if (barrierStream) {
    try {
      barrierStream.end('go\n');
    } catch {
      /* Already closed */
    }
  }

  let stdout = '';
  let stderr = '';
  let abortReason = null;
  let abortAt = 0;
  let termEscalation = null;
  let killEscalation = null;

  const triggerGroupKill = () => {
    if (!abortAt) {
      abortAt = Date.now();

      try {
        barrierStream?.end();
      } catch {
        /* Already closed */
      }

      try {
        child.stdin?.end();
      } catch {
        /* Already closed */
      }

      killProcessTree(child, pgid, treeId, abortSignalName);

      if (abortSignalName !== 'SIGTERM') {
        termEscalation = setTimeout(() => {
          killProcessTree(child, pgid, treeId, 'SIGTERM');
        }, Math.max(50, Math.floor(killGraceMs / 2)));
        termEscalation.unref();
      }

      killEscalation = setTimeout(() => {
        killProcessTree(child, pgid, treeId, 'SIGKILL');
      }, killGraceMs);
      killEscalation.unref();
    }
  };

  const onAbort = () => {
    abortReason = signal.reason;
    triggerGroupKill();
  };

  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  if (captureOutput) {
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
    });
    child.stderr.on('data', chunk => {
      stderr += chunk;
    });

    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  }

  const leaderSettled = new Promise(resolveLeader => {
    let done = false;
    const finish = payload => {
      if (!done) {
        done = true;
        resolveLeader(payload);
      }
    };

    child.once('error', err => finish({ err, code: null, sig: null }));
    child.once('close', (code, sig) => finish({ err: null, code, sig }));
  });

  const exitedPromise = leaderSettled.then(async () => {
    if (pgid && isGroupAlive(pgid, treeId)) {
      if (!abortAt) {
        triggerGroupKill();
      }

      const hardDeadline = Date.now() + drainDeadlineMs;

      while (isGroupAlive(pgid, treeId) && Date.now() < hardDeadline) {
        if (abortAt > 0 && Date.now() - abortAt >= killGraceMs) {
          killProcessTree(child, pgid, treeId, 'SIGKILL');
        }

        await delayMs(25);
      }

      if (isGroupAlive(pgid, treeId)) {
        killProcessTree(child, pgid, treeId, 'SIGKILL');

        throw new Error(`Process group ${pgid} remained alive after containment deadline`);
      }
    }

    if (termEscalation) {
      clearTimeout(termEscalation);
      termEscalation = null;
    }

    if (killEscalation) {
      clearTimeout(killEscalation);
      killEscalation = null;
    }

    if (pgid) {
      unregisterLockChildPgid(signal, pgid);
    }
  });

  trackLockCleanup(signal, exitedPromise);

  return leaderSettled.then(async outcome => {
    await exitedPromise;

    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }

    if (abortReason || signal?.aborted) {
      throw abortReason ?? signal.reason;
    }

    if (outcome.err) {
      throw outcome.err;
    }

    return { code: outcome.code, sig: outcome.sig, stdout, stderr };
  });
}

export async function spawnWithLockSignal(cmd, args, opts = {}, signal = null) {
  const outcome = await runManagedChild(cmd, args, opts, signal);

  return outcome.sig ? 1 : (outcome.code ?? 1);
}

async function runPsqlAsync(env, pg, dbName, sqlArgs, input, root = ROOT, signal = null) {
  const conn = `postgresql://${pg.superUser}@${pg.host}:${pg.port}/${dbName}${pg.urlQuery ?? ''}`;
  const outcome = await runManagedChild(
    'psql',
    ['-X', conn, '-v', 'ON_ERROR_STOP=1', ...sqlArgs],
    { cwd: root, env: sanitizePgChildEnv(env, pg), input, captureOutput: true },
    signal,
  );

  if (outcome.code !== 0 || outcome.sig !== null) {
    throw new Error(`psql failed on ${dbName}: ${(outcome.stderr || outcome.stdout).trim()}`);
  }

  return outcome.stdout.trim();
}

async function verifyClusterIdentity(env, pg, dbName, root, signal) {
  const out = await runPsqlAsync(env, pg, dbName, [
    '-Atc',
    "SELECT current_user || '|' || current_database() || '|' || COALESCE(inet_server_port()::text, '0') || '|' || (SELECT system_identifier::text FROM pg_control_system());",
  ], undefined, root, signal);
  const [connectedUser = '', connectedDb = '', connectedPort = '0', systemIdentifier = ''] = out.split('|');

  if (connectedUser !== pg.superUser || connectedDb !== dbName) {
    throw new Error(
      `Refusing destructive operation on mismatched PostgreSQL session (expected ${pg.superUser}@${dbName}, got ${connectedUser}@${connectedDb})`,
    );
  }

  if (!pg.targetsDocker && connectedPort !== '0' && connectedPort !== pg.port) {
    throw new Error(
      `Refusing destructive operation on redirected PostgreSQL port (expected ${pg.port}, connected to ${connectedPort})`,
    );
  }

  return systemIdentifier;
}

async function verifyRoleCanLoginAsync(env, pg, role, password, dbName, root, signal) {
  const conn = `postgresql://${role}@${pg.host}:${pg.port}/${dbName}${pg.urlQuery ?? ''}`;

  try {
    const outcome = await runManagedChild(
      'psql',
      ['-X', conn, '-Atc', 'SELECT 1;'],
      { cwd: root, env: sanitizePgChildEnv(env, { ...pg, password }), captureOutput: true },
      signal,
    );

    return outcome.code === 0 && outcome.sig === null && outcome.stdout.trim() === '1';
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }

    return false;
  }
}

export function runPsql(env, pg, dbName, sqlArgs, input, root = ROOT) {
  const conn = `postgresql://${pg.superUser}@${pg.host}:${pg.port}/${dbName}${pg.urlQuery ?? ''}`;
  const res = spawnSync('psql', ['-X', conn, '-v', 'ON_ERROR_STOP=1', ...sqlArgs], {
    cwd: root,
    env: sanitizePgChildEnv(env, pg),
    input,
    encoding: 'utf8',
    stdio: [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  });

  if (res.status !== 0) {
    throw new Error(`psql failed on ${dbName}: ${(res.stderr || res.stdout).trim()}`);
  }

  return res.stdout.trim();
}

async function snapshotRoleState(env, pg, root, signal) {
  const out = await runPsqlAsync(env, pg, 'postgres', [
    '-Atc',
    [
      "SELECT json_build_object(",
      "  'oid', a.oid::text,",
      "  'rolname', a.rolname,",
      "  'rolpassword', a.rolpassword,",
      "  'rolcanlogin', a.rolcanlogin,",
      "  'rolsuper', a.rolsuper,",
      "  'rolcreatedb', a.rolcreatedb,",
      "  'rolcreaterole', a.rolcreaterole,",
      "  'rolinherit', a.rolinherit,",
      "  'rolbypassrls', a.rolbypassrls,",
      "  'rolreplication', a.rolreplication,",
      "  'comment', pg_catalog.shobj_description(a.oid, 'pg_authid'),",
      "  'hasExternalDeps', EXISTS (SELECT 1 FROM pg_shdepend d WHERE d.refclassid = 'pg_authid'::regclass AND d.refobjid = a.oid),",
      "  'rolconfig', COALESCE(r.rolconfig, ARRAY[]::text[]),",
      "  'memberships', COALESCE((SELECT json_agg(json_build_object('role', pr.rolname, 'admin', m.admin_option, 'inherit', m.inherit_option, 'set', m.set_option) ORDER BY pr.rolname) FROM pg_auth_members m JOIN pg_roles pr ON pr.oid = m.roleid WHERE m.member = a.oid), '[]'::json)",
      ")::text",
      'FROM pg_authid a',
      'JOIN pg_roles r ON r.oid = a.oid',
      `WHERE a.rolname IN ('${pg.appRole}', '${pg.authRole}');`,
    ].join(' '),
  ], undefined, root, signal);
  const map = new Map();

  for (const line of out.split('\n').filter(Boolean)) {
    const row = JSON.parse(line);

    map.set(row.rolname, row);
  }

  return map;
}

const LIST_VALUED_GUCS = new Set([
  'local_preload_libraries',
  'log_destination',
  'search_path',
  'session_preload_libraries',
  'shared_preload_libraries',
  'temp_tablespaces',
]);

function parseRoleConfigMap(entries) {
  const map = new Map();

  for (const cfg of entries) {
    const eq = cfg.indexOf('=');

    if (eq > 0) {
      map.set(cfg.slice(0, eq), cfg.slice(eq + 1));
    }
  }

  return map;
}

export function parsePgGucList(raw) {
  const items = [];
  let i = 0;

  while (i < raw.length) {
    while (i < raw.length && /\s/.test(raw[i])) {
      i += 1;
    }

    if (i >= raw.length) {
      break;
    }

    if (raw[i] === '"') {
      i += 1;
      let item = '';

      while (i < raw.length) {
        if (raw[i] === '"' && raw[i + 1] === '"') {
          item += '"';
          i += 2;
        } else if (raw[i] === '"') {
          i += 1;
          break;
        } else {
          item += raw[i];
          i += 1;
        }
      }

      items.push(item);

      while (i < raw.length && raw[i] !== ',') {
        i += 1;
      }

      if (raw[i] === ',') {
        i += 1;
      }
    } else {
      const start = i;

      while (i < raw.length && raw[i] !== ',') {
        i += 1;
      }

      items.push(raw.slice(start, i).trim());

      if (raw[i] === ',') {
        i += 1;
      }
    }
  }

  return items;
}

function serializeRoleState(snapshot) {
  if (!snapshot) {
    return null;
  }

  return Object.fromEntries(snapshot.entries());
}

function deserializeRoleState(raw) {
  if (!raw) {
    return null;
  }

  if (raw instanceof Map) {
    return raw;
  }

  return new Map(Object.entries(raw));
}

const ROLE_PREP_COMMENT_PREFIX = 'tezaccount-e2e-role-prep:';
const ROLE_COMMIT_COMMENT_PREFIX = 'tezaccount-e2e-role-committed:';

function isForeignRoleOwnership(comment, prepId) {
  if (!comment || typeof comment !== 'string') {
    return false;
  }

  if (!comment.startsWith(ROLE_PREP_COMMENT_PREFIX) && !comment.startsWith(ROLE_COMMIT_COMMENT_PREFIX)) {
    return false;
  }

  return !prepId || comment !== `${ROLE_PREP_COMMENT_PREFIX}${prepId}`;
}

async function markRolesCommitted(env, pg, prepId, root, signal) {
  if (!prepId) {
    return;
  }

  const expected = `${ROLE_PREP_COMMENT_PREFIX}${prepId}`;
  const committed = `${ROLE_COMMIT_COMMENT_PREFIX}${prepId}`;
  const current = await snapshotRoleState(env, pg, root, signal);
  const stmts = ['BEGIN;'];

  for (const role of [pg.appRole, pg.authRole]) {
    const curr = current.get(role);

    if (curr && curr.comment === expected) {
      stmts.push(`COMMENT ON ROLE "${role}" IS '${committed.replaceAll("'", "''")}';`);
    }
  }

  if (stmts.length > 1) {
    stmts.push('COMMIT;');
    await runPsqlAsync(env, pg, 'postgres', [], `${stmts.join('\n')}\n`, root, signal);
  }
}

async function restoreRoleState(env, pg, rawSnapshot, root, signal, prepId = '') {
  const snapshot = deserializeRoleState(rawSnapshot);

  if (!snapshot) {
    return;
  }

  const current = await snapshotRoleState(env, pg, root, signal);
  const statements = ['BEGIN;'];

  for (const role of [pg.appRole, pg.authRole]) {
    const curr = current.get(role);

    if (isForeignRoleOwnership(curr?.comment, prepId)) {
      continue;
    }

    if (!snapshot.has(role)) {
      if (!curr || curr.hasExternalDeps) {
        continue;
      }

      if (prepId && curr.comment !== `${ROLE_PREP_COMMENT_PREFIX}${prepId}`) {
        continue;
      }

      statements.push(`DROP ROLE IF EXISTS "${role}";`);
      continue;
    }

    const prev = snapshot.get(role);

    if (curr && prev.oid && curr.oid && curr.oid !== prev.oid) {
      continue;
    }

    const attrs = [
      prev.rolcanlogin ? 'LOGIN' : 'NOLOGIN',
      prev.rolsuper ? 'SUPERUSER' : 'NOSUPERUSER',
      prev.rolcreatedb ? 'CREATEDB' : 'NOCREATEDB',
      prev.rolcreaterole ? 'CREATEROLE' : 'NOCREATEROLE',
      prev.rolinherit ? 'INHERIT' : 'NOINHERIT',
      prev.rolbypassrls ? 'BYPASSRLS' : 'NOBYPASSRLS',
      prev.rolreplication ? 'REPLICATION' : 'NOREPLICATION',
      prev.rolpassword === null ? 'PASSWORD NULL' : `PASSWORD '${String(prev.rolpassword).replaceAll("'", "''")}'`,
    ].join(' ');

    if (!curr) {
      statements.push(`CREATE ROLE "${role}" WITH ${attrs};`);
    } else {
      statements.push(`ALTER ROLE "${role}" WITH ${attrs};`);
    }

    if (prev.comment === null || prev.comment === undefined) {
      statements.push(`COMMENT ON ROLE "${role}" IS NULL;`);
    } else {
      statements.push(`COMMENT ON ROLE "${role}" IS '${String(prev.comment).replaceAll("'", "''")}';`);
    }

    const prevMembers = new Map((prev.memberships ?? []).map(m => [m.role, m]));
    const currMembers = new Map((curr?.memberships ?? []).map(m => [m.role, m]));

    for (const parentRole of currMembers.keys()) {
      if (!prevMembers.has(parentRole)) {
        statements.push(`REVOKE "${parentRole.replaceAll('"', '""')}" FROM "${role}";`);
      }
    }

    for (const [parentRole, m] of prevMembers.entries()) {
      const c = currMembers.get(parentRole);

      if (!c || c.admin !== m.admin || c.inherit !== m.inherit || c.set !== m.set) {
        const quotedParent = parentRole.replaceAll('"', '""');

        statements.push(
          `GRANT "${quotedParent}" TO "${role}" WITH ADMIN ${m.admin ? 'TRUE' : 'FALSE'}, INHERIT ${m.inherit ? 'TRUE' : 'FALSE'}, SET ${m.set ? 'TRUE' : 'FALSE'};`,
        );
      }
    }

    const prevCfg = parseRoleConfigMap(prev.rolconfig ?? []);
    const currCfg = parseRoleConfigMap(curr?.rolconfig ?? []);

    for (const key of currCfg.keys()) {
      if (!prevCfg.has(key)) {
        statements.push(`ALTER ROLE "${role}" RESET "${key.replaceAll('"', '""')}";`);
      }
    }

    for (const [key, val] of prevCfg.entries()) {
      if (currCfg.get(key) === val) {
        continue;
      }

      const quotedKey = key.replaceAll('"', '""');

      if (LIST_VALUED_GUCS.has(key.toLowerCase())) {
        const elems = parsePgGucList(val);
        const formatted = elems.length === 0
          ? "''"
          : elems.map(el => `'${el.replaceAll("'", "''")}'`).join(', ');

        statements.push(`ALTER ROLE "${role}" SET "${quotedKey}" TO ${formatted};`);
      } else {
        statements.push(`ALTER ROLE "${role}" SET "${quotedKey}" = '${val.replaceAll("'", "''")}';`);
      }
    }
  }

  statements.push('COMMIT;');
  await runPsqlAsync(env, pg, 'postgres', [], `${statements.join('\n')}\n`, root, signal);
}

export function tempTemplateDbNames(baseDb, runDb) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const tag = createHash('sha256')
      .update(attempt === 0 ? baseDb : `${baseDb}:${attempt}`)
      .digest('hex')
      .slice(0, 32);
    const stageDb = `tezaccount_e2e_s_${tag}`;
    const backupDb = `tezaccount_e2e_b_${tag}`;

    if (stageDb !== baseDb && stageDb !== runDb && backupDb !== baseDb && backupDb !== runDb) {
      return { stageDb, backupDb };
    }
  }

  throw new Error('Failed to allocate unique staging/backup E2E database names');
}

function templateDbLockKeys(pg) {
  const { stageDb, backupDb } = tempTemplateDbNames(pg.baseDb, pg.runDb);

  return [dbLockKey(pg, pg.baseDb), dbLockKey(pg, stageDb), dbLockKey(pg, backupDb)].sort();
}

function pgRoleResourceKeys(pg) {
  return [`role:${pg.appRole}`, `role:${pg.authRole}`].sort();
}

function pgTemplateDbResourceKeys(pg) {
  const { stageDb, backupDb } = tempTemplateDbNames(pg.baseDb, pg.runDb);

  return [`db:${pg.baseDb}`, `db:${stageDb}`, `db:${backupDb}`].sort();
}

async function queryTemplateDbPresence(env, pg, stageDb, backupDb, root, signal) {
  const out = await runPsqlAsync(env, pg, 'postgres', [
    '-Atc',
    [
      `SELECT COALESCE((SELECT oid::text FROM pg_database WHERE datname = '${pg.baseDb}'), '')`,
      `|| '|' || COALESCE((SELECT oid::text FROM pg_database WHERE datname = '${stageDb}'), '')`,
      `|| '|' || COALESCE((SELECT oid::text FROM pg_database WHERE datname = '${backupDb}'), '');`,
    ].join(' '),
  ], undefined, root, signal);
  const [baseOid = '', stageOid = '', backupOid = ''] = out.split('|');

  return {
    baseOid,
    stageOid,
    backupOid,
    baseExists: Boolean(baseOid),
    stageExists: Boolean(stageOid),
    backupExists: Boolean(backupOid),
  };
}

async function reconcileInterruptedPrepUnlocked(env, pg, prepState, root, signal) {
  const cleanupErrors = [];
  const currentClusterId = await verifyClusterIdentity(env, pg, 'postgres', root, signal);

  if (prepState.clusterId && currentClusterId && prepState.clusterId !== currentClusterId) {
    clearTemplateRecoveryJournal(pg);
    prepState.needsRecovery = false;

    return cleanupErrors;
  }

  if (!prepState.appRole || !prepState.authRole || prepState.appRole !== pg.appRole || prepState.authRole !== pg.authRole) {
    return [
      `Incompatible template recovery role context (journal=${prepState.appRole ?? 'missing'}/${prepState.authRole ?? 'missing'}, target=${pg.appRole}/${pg.authRole})`,
    ];
  }

  const presence = await queryTemplateDbPresence(env, pg, prepState.stageDb, prepState.backupDb, root, signal);
  const prevBaseOid = prepState.prevBaseOid ?? '';
  const stageOid = prepState.stageOid ?? '';
  const ourStagePromoted = Boolean(stageOid && presence.baseExists && presence.baseOid === stageOid);
  const superseded = Boolean(!ourStagePromoted && presence.baseExists && presence.baseOid !== prevBaseOid);
  const stageMatchesOurs = Boolean(presence.stageExists && stageOid && presence.stageOid === stageOid);
  const backupMatchesOurs = Boolean(presence.backupExists && prevBaseOid && presence.backupOid === prevBaseOid);
  const stageConflicts = Boolean(presence.stageExists && (!stageOid || presence.stageOid !== stageOid));
  const backupConflicts = Boolean(presence.backupExists && (!prevBaseOid || presence.backupOid !== prevBaseOid));

  if (superseded) {
    if (stageMatchesOurs) {
      try {
        await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${prepState.stageDb}" WITH (FORCE);`], undefined, root, signal);
      } catch (dropErr) {
        cleanupErrors.push(`stage cleanup: ${dropErr instanceof Error ? dropErr.message : String(dropErr)}`);
      }
    } else if (stageConflicts) {
      cleanupErrors.push(`conflicting stage DB OID (${presence.stageOid} !== ${stageOid || 'none'})`);
    }

    if (backupMatchesOurs) {
      try {
        await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${prepState.backupDb}" WITH (FORCE);`], undefined, root, signal);
      } catch (dropErr) {
        cleanupErrors.push(`backup cleanup: ${dropErr instanceof Error ? dropErr.message : String(dropErr)}`);
      }
    } else if (backupConflicts) {
      cleanupErrors.push(`conflicting backup DB OID (${presence.backupOid} !== ${prevBaseOid || 'none'})`);
    }

    if (cleanupErrors.length === 0) {
      clearTemplateRecoveryJournal(pg);
      prepState.needsRecovery = false;
    }

    return cleanupErrors;
  }

  if (ourStagePromoted) {
    if (backupMatchesOurs) {
      try {
        await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${prepState.backupDb}" WITH (FORCE);`], undefined, root, signal);
      } catch (dropErr) {
        cleanupErrors.push(`backup cleanup: ${dropErr instanceof Error ? dropErr.message : String(dropErr)}`);
      }
    } else if (backupConflicts) {
      cleanupErrors.push(`conflicting backup DB OID (${presence.backupOid} !== ${prevBaseOid || 'none'})`);
    }

    if (stageMatchesOurs) {
      try {
        await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${prepState.stageDb}" WITH (FORCE);`], undefined, root, signal);
      } catch (dropErr) {
        cleanupErrors.push(`stage cleanup: ${dropErr instanceof Error ? dropErr.message : String(dropErr)}`);
      }
    } else if (stageConflicts) {
      cleanupErrors.push(`conflicting stage DB OID (${presence.stageOid} !== ${stageOid || 'none'})`);
    }

    if (cleanupErrors.length === 0) {
      try {
        await markRolesCommitted(env, pg, prepState.prepId ?? '', root, signal);
      } catch (markErr) {
        cleanupErrors.push(`role commit stamp: ${markErr instanceof Error ? markErr.message : String(markErr)}`);
      }
    }

    if (cleanupErrors.length === 0) {
      clearTemplateRecoveryJournal(pg);
      prepState.promoted = true;
      prepState.needsRecovery = false;
    }

    return cleanupErrors;
  }

  if (stageConflicts) {
    cleanupErrors.push(`conflicting stage DB OID (${presence.stageOid} !== ${stageOid || 'none'})`);
  }

  if (backupConflicts) {
    cleanupErrors.push(`conflicting backup DB OID (${presence.backupOid} !== ${prevBaseOid || 'none'})`);
  }

  if (cleanupErrors.length > 0) {
    return cleanupErrors;
  }

  if (!presence.baseExists && backupMatchesOurs) {
    try {
      await runPsqlAsync(env, pg, 'postgres', ['-c', `ALTER DATABASE "${prepState.backupDb}" RENAME TO "${pg.baseDb}";`], undefined, root, signal);
    } catch (rbErr) {
      cleanupErrors.push(`template rollback: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`);
    }
  } else if (presence.baseExists && backupMatchesOurs) {
    try {
      await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${prepState.backupDb}" WITH (FORCE);`], undefined, root, signal);
    } catch (dropErr) {
      cleanupErrors.push(`backup cleanup: ${dropErr instanceof Error ? dropErr.message : String(dropErr)}`);
    }
  }

  if (stageMatchesOurs) {
    try {
      await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${prepState.stageDb}" WITH (FORCE);`], undefined, root, signal);
    } catch (dropErr) {
      cleanupErrors.push(`stage cleanup: ${dropErr instanceof Error ? dropErr.message : String(dropErr)}`);
    }
  }

  if (prepState.prevRoleState) {
    try {
      await restoreRoleState(env, pg, prepState.prevRoleState, root, signal, prepState.prepId ?? '');
    } catch (pwErr) {
      cleanupErrors.push(`role rollback: ${pwErr instanceof Error ? pwErr.message : String(pwErr)}`);
    }
  }

  if (cleanupErrors.length === 0) {
    clearTemplateRecoveryJournal(pg);
    prepState.needsRecovery = false;
  }

  return cleanupErrors;
}

async function healInterruptedTemplateDbUnlocked(env, pg, stageDb, backupDb, root, signal) {
  const journal = readTemplateRecoveryJournal(pg);

  if (journal && journal.stageDb && journal.backupDb) {
    const journalErrors = await reconcileInterruptedPrepUnlocked(env, pg, journal, root, signal);

    if (journalErrors.length > 0) {
      throw new Error(`Failed to recover persisted template DB journal: ${journalErrors.join('; ')}`);
    }

    return;
  }

  const presence = await queryTemplateDbPresence(env, pg, stageDb, backupDb, root, signal);

  if (!presence.baseExists && presence.backupExists) {
    await runPsqlAsync(env, pg, 'postgres', ['-c', `ALTER DATABASE "${backupDb}" RENAME TO "${pg.baseDb}";`], undefined, root, signal);
  } else if (presence.backupExists) {
    await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${backupDb}" WITH (FORCE);`], undefined, root, signal);
  }

  if (presence.stageExists) {
    await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${stageDb}" WITH (FORCE);`], undefined, root, signal);
  }
}

async function recoverInterruptedTemplatePrep(env, pg, prepState, root) {
  const roleKeys = [roleLockKey(pg, pg.appRole), roleLockKey(pg, pg.authRole)].sort();
  const recoveryAbort = AbortSignal.timeout(15_000);

  await withFileLocks([...roleKeys, ...templateDbLockKeys(pg)], async (_tokens, fileSignal) => {
    const pgKeys = [...pgRoleResourceKeys(pg), ...pgTemplateDbResourceKeys(pg)];

    await withPgAdvisoryLocks(env, pg, pgKeys, async pgSignal => {
      const recSignal = combineLockSignals([fileSignal, pgSignal]);
      const cleanupErrors = await reconcileInterruptedPrepUnlocked(env, pg, prepState, root, recSignal);

      if (cleanupErrors.length > 0) {
        throw new Error(cleanupErrors.join('; '));
      }
    }, 15_000, fileSignal);
  }, 15_000, recoveryAbort);
}

async function ensureTemplateDbUnlocked(env, pg, options = {}, signal = null, prepState = null) {
  const root = options.root ?? ROOT;
  const execPush = options.execPush ?? (async pushEnv => {
    const status = await spawnWithLockSignal(
      'pnpm',
      ['--filter', '@tezaccount/db', 'exec', 'drizzle-kit', 'push', '--force'],
      { env: sanitizePgChildEnv(pushEnv, pg), stdio: ['ignore', 'inherit', 'inherit'] },
      signal,
    );

    if (status !== 0) {
      throw new Error(`Command failed (${status}): pnpm --filter @tezaccount/db exec drizzle-kit push --force`);
    }
  });
  const promoteDb = options.promoteDb ?? ((stageDb, baseDb) => runPsqlAsync(
    env,
    pg,
    'postgres',
    ['-c', `ALTER DATABASE "${stageDb}" RENAME TO "${baseDb}";`],
    undefined,
    root,
    signal,
  ));
  const dropBackupDb = options.dropBackupDb ?? (backupDb => runPsqlAsync(
    env,
    pg,
    'postgres',
    ['-c', `DROP DATABASE IF EXISTS "${backupDb}" WITH (FORCE);`],
    undefined,
    root,
    signal,
  ));
  const { stageDb, backupDb } = tempTemplateDbNames(pg.baseDb, pg.runDb);
  const clusterId = await verifyClusterIdentity(env, pg, 'postgres', root, signal);

  await healInterruptedTemplateDbUnlocked(env, pg, stageDb, backupDb, root, signal);

  const schemaHash = computeDbSchemaHash(root, pg);
  const stamp = `tezaccount-schema:${schemaHash}`;
  const stateOut = await runPsqlAsync(env, pg, 'postgres', [
    '-Atc',
    [
      `SELECT COALESCE((SELECT pg_catalog.shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = '${pg.baseDb}'), '')`,
      `|| '|' || (SELECT COUNT(*)::text FROM pg_roles r WHERE r.rolname IN ('${pg.appRole}', '${pg.authRole}') AND r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolinherit AND NOT r.rolbypassrls AND NOT r.rolreplication AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid))`,
      `|| '|' || COALESCE((SELECT oid::text FROM pg_database WHERE datname = '${pg.baseDb}'), '');`,
    ].join(' '),
  ], undefined, root, signal);
  const [currentStamp, roleCount, prevBaseOid = ''] = stateOut.split('|');

  if (
    currentStamp === stamp
    && roleCount === '2'
    && env.E2E_FORCE_TEMPLATE_REBUILD !== '1'
    && await verifyRoleCanLoginAsync(env, pg, pg.appRole, pg.appPassword, pg.baseDb, root, signal)
    && await verifyRoleCanLoginAsync(env, pg, pg.authRole, pg.authPassword, pg.baseDb, root, signal)
  ) {
    process.stdout.write(`E2E template DB '${pg.baseDb}' up to date (${schemaHash.slice(0, 8)})\n`);

    return { rebuilt: false, schemaHash };
  }

  const hasExisting = Boolean(prevBaseOid);
  const prevRoleState = await snapshotRoleState(env, pg, root, signal);
  const localPrepState = prepState ?? { needsRecovery: false, promoted: false };
  const prepId = randomBytes(12).toString('hex');
  let movedExistingToBackup = false;

  localPrepState.clusterId = clusterId;
  localPrepState.prepId = prepId;
  localPrepState.appRole = pg.appRole;
  localPrepState.authRole = pg.authRole;
  localPrepState.stageDb = stageDb;
  localPrepState.backupDb = backupDb;
  localPrepState.prevBaseOid = prevBaseOid;
  localPrepState.stageOid = '';
  localPrepState.prevRoleState = prevRoleState;
  localPrepState.needsRecovery = true;
  localPrepState.promoted = false;

  const persistJournal = () => {
    writeTemplateRecoveryJournal(pg, {
      clusterId: localPrepState.clusterId,
      prepId: localPrepState.prepId,
      appRole: localPrepState.appRole,
      authRole: localPrepState.authRole,
      stageDb: localPrepState.stageDb,
      backupDb: localPrepState.backupDb,
      prevBaseOid: localPrepState.prevBaseOid,
      stageOid: localPrepState.stageOid,
      prevRoleState: serializeRoleState(localPrepState.prevRoleState),
    });
  };

  process.stdout.write(`Preparing E2E template DB '${pg.baseDb}' (${schemaHash.slice(0, 8)})...\n`);

  try {
    await runPsqlAsync(env, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${stageDb}" WITH (FORCE);`], undefined, root, signal);
    await runPsqlAsync(env, pg, 'postgres', ['-c', `CREATE DATABASE "${stageDb}";`], undefined, root, signal);

    const stageOid = await runPsqlAsync(
      env,
      pg,
      'postgres',
      ['-Atc', `SELECT oid::text FROM pg_database WHERE datname = '${stageDb}';`],
      undefined,
      root,
      signal,
    );

    localPrepState.stageOid = stageOid;
    persistJournal();

    await runPsqlAsync(env, pg, stageDb, [], readFileSync(join(root, 'packages/db/src/sql/pre-push.sql'), 'utf8'), root, signal);

    const pushEnv = {
      ...sanitizePgChildEnv(env, pg),
      DATABASE_ADMIN_URL: `postgresql://${pg.superUser}@${pg.host}:${pg.port}/${stageDb}${pg.urlQuery ?? ''}`,
      DATABASE_URL: `postgresql://${pg.appRole}:${encodeURIComponent(pg.appPassword)}@${pg.host}:${pg.port}/${stageDb}${pg.urlQuery ?? ''}`,
      DATABASE_AUTH_URL: `postgresql://${pg.authRole}:${encodeURIComponent(pg.authPassword)}@${pg.host}:${pg.port}/${stageDb}${pg.urlQuery ?? ''}`,
    };

    await execPush(pushEnv);

    const prepComment = `${ROLE_PREP_COMMENT_PREFIX}${prepId}`.replaceAll("'", "''");
    const rolePrepStampSql = [
      `COMMENT ON ROLE "${pg.appRole}" IS '${prepComment}';`,
      `COMMENT ON ROLE "${pg.authRole}" IS '${prepComment}';`,
      '',
    ].join('\n');
    const rlsSql = E2E_ROLE_SQL_GUARD + readFileSync(join(root, 'packages/db/src/sql/rls-and-invariants.sql'), 'utf8') + '\n' + rolePrepStampSql;

    await runPsqlAsync(env, pg, stageDb, [
      '-1',
      '-v', `app_role=${pg.appRole}`,
      '-v', `auth_role=${pg.authRole}`,
      '-v', `app_password=${pg.appPassword}`,
      '-v', `auth_password=${pg.authPassword}`,
    ], rlsSql, root, signal);
    await runPsqlAsync(env, pg, 'postgres', ['-c', `COMMENT ON DATABASE "${stageDb}" IS '${stamp}';`], undefined, root, signal);

    if (hasExisting) {
      await runPsqlAsync(
        env,
        pg,
        'postgres',
        ['-c', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${pg.baseDb}' AND pid <> pg_backend_pid();`],
        undefined,
        root,
        signal,
      );
      await runPsqlAsync(env, pg, 'postgres', ['-c', `ALTER DATABASE "${pg.baseDb}" RENAME TO "${backupDb}";`], undefined, root, signal);
      movedExistingToBackup = true;
    }

    await promoteDb(stageDb, pg.baseDb);
    await markRolesCommitted(env, pg, prepId, root, signal);
    clearTemplateRecoveryJournal(pg);
    localPrepState.promoted = true;
    localPrepState.needsRecovery = false;
  } catch (err) {
    if (signal?.aborted) {
      throw signal.reason;
    }

    let cleanupErrors = [];

    try {
      cleanupErrors = await reconcileInterruptedPrepUnlocked(env, pg, localPrepState, root, signal);
    } catch (recErr) {
      cleanupErrors = [recErr instanceof Error ? recErr.message : String(recErr)];
    }

    if (cleanupErrors.length > 0) {
      throw new Error(`${err instanceof Error ? err.message : String(err)} (cleanup issues: ${cleanupErrors.join('; ')})`);
    }

    throw err;
  }

  if (movedExistingToBackup) {
    await dropBackupDb(backupDb);
  }

  return { rebuilt: true, schemaHash };
}

export async function ensureTemplateDb(env, pg, options = {}) {
  const root = options.root ?? ROOT;
  const roleKeys = [roleLockKey(pg, pg.appRole), roleLockKey(pg, pg.authRole)].sort();
  const prepState = { needsRecovery: false, promoted: false };

  try {
    return await withFileLocks(
      [...roleKeys, ...templateDbLockKeys(pg)],
      (_tokens, fileSignal, pids) => {
        const pgKeys = [...pgRoleResourceKeys(pg), ...pgTemplateDbResourceKeys(pg)];

        return withPgAdvisoryLocks(env, pg, pgKeys, (pgSignal, pgLockPid) => {
          const combinedSignal = combineLockSignals([fileSignal, pgSignal]);

          options.onLocksAcquired?.({ ...pids, pgAdvisory: pgLockPid });

          return ensureTemplateDbUnlocked(env, pg, options, combinedSignal, prepState);
        }, 180_000, fileSignal);
      },
      180_000,
      options.signal ?? null,
    );
  } catch (err) {
    if (prepState.needsRecovery && !prepState.promoted) {
      try {
        await recoverInterruptedTemplatePrep(env, pg, prepState, root);
      } catch (recErr) {
        throw new Error(
          `${err instanceof Error ? err.message : String(err)} (recovery failed: ${recErr instanceof Error ? recErr.message : String(recErr)})`,
        );
      }
    }

    throw err;
  }
}

export function buildE2eChildEnv(baseEnv, pg, shimDir) {
  return {
    ...sanitizePgChildEnv(baseEnv, pg),
    PATH: shimDir ? `${shimDir}:${baseEnv.PATH ?? ''}` : baseEnv.PATH,
    E2E_PG_HOST: pg.host,
    E2E_PG_PORT: pg.port,
    E2E_PG_SUPER: pg.superUser,
    E2E_BASE_DB: pg.baseDb,
    E2E_DB_NAME: pg.runDb,
    E2E_APP_ROLE: pg.appRole,
    E2E_AUTH_ROLE: pg.authRole,
    E2E_APP_PASSWORD: pg.appPassword,
    E2E_AUTH_PASSWORD: pg.authPassword,
    E2E_PG_QUERY: pg.urlQuery ?? '',
    E2E_DATABASE_URL: pg.appUrl,
    E2E_DATABASE_AUTH_URL: pg.authUrl,
    E2E_PORT: pg.e2ePort,
  };
}

async function probeHealthUrl(healthUrl, timeoutMs = 1_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(healthUrl, { signal: ctrl.signal });

    return { status: res.status, revision: res.headers.get('x-tezaccount-revision') };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function startManagedE2eServer(childEnv, pg, lockSignal, options = {}) {
  const healthUrl = `http://127.0.0.1:${pg.e2ePort}/api/health`;
  const existing = await probeHealthUrl(healthUrl, 500);

  if (existing !== null) {
    throw new Error(`${healthUrl} is already used (HTTP ${existing.status})`);
  }

  const runInstanceId = randomBytes(20).toString('hex');
  const serverScript = options.serverScript ?? join(ROOT, 'e2e/start-e2e-server.mjs');
  const readyTimeoutMs = options.readyTimeoutMs ?? 90_000;
  const serverAbort = new AbortController();
  const serverDiedAbort = new AbortController();
  const serverSignal = combineLockSignals([lockSignal, serverAbort.signal]);
  const serverRun = runManagedChild(
    process.execPath,
    [serverScript],
    {
      env: { ...childEnv, E2E_STDIN_LIFECYCLE: '1', RELEASE_SHA: runInstanceId },
      stdio: ['pipe', 'inherit', 'inherit'],
    },
    serverSignal,
  );
  let serverExitedEarly = null;

  serverRun.then(
    res => {
      const exitErr = new Error(`Managed E2E server exited unexpectedly (code=${res.code ?? 'null'}, signal=${res.sig ?? 'none'})`);

      serverExitedEarly = exitErr;

      if (!serverAbort.signal.aborted && !serverDiedAbort.signal.aborted) {
        serverDiedAbort.abort(exitErr);
      }
    },
    err => {
      serverExitedEarly = err;

      if (!serverAbort.signal.aborted && !serverDiedAbort.signal.aborted) {
        serverDiedAbort.abort(err);
      }
    },
  );

  const stop = async () => {
    if (!serverAbort.signal.aborted) {
      serverAbort.abort(new Error('Stopping managed E2E server'));
    }

    try {
      await serverRun;
    } catch (err) {
      if (err instanceof Error && err.message.includes('remained alive after containment deadline')) {
        throw err;
      }
    }
  };

  const deadline = Date.now() + readyTimeoutMs;

  try {
    while (Date.now() < deadline) {
      if (lockSignal.aborted) {
        throw lockSignal.reason;
      }

      if (serverExitedEarly) {
        throw serverExitedEarly;
      }

      const probe = await probeHealthUrl(healthUrl, 1_000);

      if (probe !== null && probe.status >= 200 && probe.status < 400 && probe.revision === runInstanceId) {
        return { stop, signal: serverDiedAbort.signal, instanceId: runInstanceId };
      }

      await delayMs(200);
    }

    throw new Error(`Timed out waiting for managed E2E server at ${healthUrl}`);
  } catch (err) {
    await stop();
    throw err;
  }
}

async function main() {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'e2e/uat-coverage.manifest.json'), 'utf8'));
  const pwArgs = selectPlaywrightArgs(process.argv.slice(2), manifest.uatSpecs);

  if (isDiscoveryOnlyArgs(pwArgs)) {
    const hasPnpm = spawnSync('pnpm', ['--version'], { stdio: 'ignore' }).status === 0;
    const cmd = hasPnpm ? 'pnpm' : 'npx';
    const args = hasPnpm
      ? ['exec', 'playwright', 'test', ...pwArgs]
      : ['--yes', 'pnpm@10.0.0', 'exec', 'playwright', 'test', ...pwArgs];
    const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });

    process.exitCode = res.status ?? 1;

    return;
  }

  const pg = resolvePgTarget(process.env, { root: ROOT });
  const shutdownAbort = new AbortController();
  let shutdownExitCode = null;
  const handleSignal = sig => {
    if (!shutdownAbort.signal.aborted) {
      shutdownExitCode = sig === 'SIGINT' ? 130 : (sig === 'SIGHUP' ? 129 : 143);
      shutdownAbort.abort(new Error(`Interrupted by ${sig}`));
    }
  };
  let shimDir = null;
  const prepState = { needsRecovery: false, promoted: false };
  let childEnv = null;

  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
  process.on('SIGHUP', handleSignal);

  try {
    shimDir = createToolShimsIfNeeded(pg, process.env);
    childEnv = buildE2eChildEnv(process.env, pg, shimDir);

    const portKey = `port:${pg.e2ePort}`;
    const buildKey = `build:${ROOT}`;
    const roleKeys = [roleLockKey(pg, pg.appRole), roleLockKey(pg, pg.authRole)].sort();
    const runKey = dbLockKey(pg, pg.runDb);

    await withFileLocks([portKey, buildKey, ...roleKeys, runKey], async (tokens, fileLockSignal) => {
      if (childEnv.E2E_SKIP_BUILD !== '1' || !existsSync(join(ROOT, 'apps/web/dist/index.html'))) {
        const buildStatus = await spawnWithLockSignal('pnpm', ['--filter', '@tezaccount/web', 'build'], { env: childEnv }, fileLockSignal);

        if (buildStatus !== 0) {
          throw new Error(`Command failed (${buildStatus}): pnpm --filter @tezaccount/web build`);
        }
      }

      const outerPgKeys = [...pgRoleResourceKeys(pg), `db:${pg.runDb}`];

      await withPgAdvisoryLocks(childEnv, pg, outerPgKeys, async outerPgSignal => {
        const lockSignal = combineLockSignals([fileLockSignal, outerPgSignal]);

        await withFileLocks(templateDbLockKeys(pg), async (_baseTokens, baseFileSignal) => {
          await withPgAdvisoryLocks(childEnv, pg, pgTemplateDbResourceKeys(pg), async basePgSignal => {
            const combinedSignal = combineLockSignals([lockSignal, baseFileSignal, basePgSignal]);

            if (combinedSignal.aborted) {
              throw combinedSignal.reason;
            }

            await ensureTemplateDbUnlocked(childEnv, pg, { root: ROOT }, combinedSignal, prepState);
            await runPsqlAsync(childEnv, pg, 'postgres', ['-c', `DROP DATABASE IF EXISTS "${pg.runDb}" WITH (FORCE);`], undefined, ROOT, combinedSignal);
            await runPsqlAsync(childEnv, pg, 'postgres', ['-c', `CREATE DATABASE "${pg.runDb}" WITH TEMPLATE "${pg.baseDb}";`], undefined, ROOT, combinedSignal);
          }, 180_000, combineLockSignals([lockSignal, baseFileSignal]));
        }, 180_000, lockSignal);

        if (lockSignal.aborted) {
          throw lockSignal.reason;
        }

        childEnv.E2E_SKIP_BUILD = '1';
        childEnv.E2E_PORT_LOCK_TOKEN = tokens[portKey];
        childEnv.E2E_BUILD_LOCK_TOKEN = tokens[buildKey];
        childEnv.E2E_APP_ROLE_LOCK_TOKEN = tokens[roleLockKey(pg, pg.appRole)];
        childEnv.E2E_AUTH_ROLE_LOCK_TOKEN = tokens[roleLockKey(pg, pg.authRole)];
        childEnv.E2E_RUNDB_LOCK_TOKEN = tokens[runKey];

        const managedServer = await startManagedE2eServer(childEnv, pg, lockSignal);

        try {
          const pwSignal = combineLockSignals([lockSignal, managedServer.signal]);
          const status = await spawnWithLockSignal(
            'pnpm',
            ['exec', 'playwright', 'test', ...pwArgs],
            { env: { ...childEnv, E2E_EXTERNAL_SERVER: '1' }, abortSignalName: 'SIGINT' },
            pwSignal,
          );

          process.exitCode = status;
        } finally {
          await managedServer.stop();
        }
      }, 180_000, fileLockSignal);
    }, 180_000, shutdownAbort.signal);
  } catch (err) {
    if (childEnv && prepState.needsRecovery && !prepState.promoted) {
      try {
        await recoverInterruptedTemplatePrep(childEnv, pg, prepState, ROOT);
      } catch (recErr) {
        process.stderr.write(`Warning: failed to recover interrupted template DB: ${recErr instanceof Error ? recErr.message : String(recErr)}\n`);
      }
    }

    if (shutdownExitCode !== null) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = shutdownExitCode;

      return;
    }

    throw err;
  } finally {
    process.off('SIGINT', handleSignal);
    process.off('SIGTERM', handleSignal);
    process.off('SIGHUP', handleSignal);

    if (shimDir) {
      try {
        rmSync(shimDir, { recursive: true, force: true });
      } catch (err) {
        process.stderr.write(`Warning: failed to remove E2E shim dir: ${err instanceof Error ? err.message : String(err)}\n`);
      }
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}
