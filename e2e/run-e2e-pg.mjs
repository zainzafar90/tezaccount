import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { spawn, spawnSync } from 'node:child_process';

const E2E_DB_RE = /^tezaccount_e2e[a-z0-9_]*$/;
const E2E_BASE_DB_RE = /^tezaccount_e2e_base(?:_[a-z0-9_]+)?$/;
const E2E_BASE_PREFIX_RE = /^tezaccount_e2e_base/;
const E2E_TEMP_PREFIX_RE = /^tezaccount_e2e_[sb]_/;
const E2E_ROLE_RE = /^tezaccount_e2e_[a-z0-9_]{1,40}$/;
const SAFE_HOST_RE = /^(?:[a-zA-Z0-9_.-]+|\[[0-9a-fA-F:.]+\])$/;
const SAFE_IDENT_RE = /^[a-zA-Z0-9_.-]+$/;
const SAFE_PG_USER_RE = /^[a-zA-Z0-9_]+$/;
const DEFAULT_CONTAINERS = ['tezaccount-pg', 'corbina-erp-pg'];
const BOOTSTRAP_VERSION = 'e2e-bootstrap-v6';
const FORBIDDEN_PG_QUERY_KEYS = new Set([
  'host', 'hostaddr', 'port', 'dbname', 'user', 'password', 'service', 'passfile',
]);
const STRIPPED_PG_TARGET_ENV_KEYS = [
  'PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGDATABASE', 'PGUSER',
  'PGSERVICE', 'PGSERVICEFILE', 'PGPASSFILE', 'PGSYSCONFDIR', 'PGREALM', 'PGOPTIONS',
];
const LOCK_CLEANUPS = new WeakMap();
const LOCK_HANDLES = new WeakMap();
const COMBINED_PARENTS = new WeakMap();

const PYTHON_DRAIN_HELPERS = [
  'def find_live_tree_procs(pgid, tree_id):',
  '  if os.path.isdir("/proc"):',
  '    my_pid = os.getpid()',
  '    needle = ("E2E_RUN_TREE_ID=" + tree_id).encode("utf-8") if tree_id else b""',
  '    pids = set()',
  '    pgrps = set()',
  '    for entry in os.listdir("/proc"):',
  '      if not entry.isdigit():',
  '        continue',
  '      pid = int(entry)',
  '      if pid == my_pid:',
  '        continue',
  '      try:',
  '        with open(f"/proc/{pid}/stat", "rb") as f:',
  '          stat_data = f.read()',
  '        rp = stat_data.rfind(b")")',
  '        if rp < 0:',
  '          continue',
  '        fields = stat_data[rp + 2:].split()',
  '        if len(fields) < 3 or fields[0] == b"Z":',
  '          continue',
  '        pgrp = int(fields[2])',
  '      except OSError:',
  '        continue',
  '      matched = (pgid > 1 and pgrp == pgid)',
  '      if not matched and needle:',
  '        try:',
  '          with open(f"/proc/{pid}/environ", "rb") as ef:',
  '            env_bytes = ef.read()',
  '          matched = needle in env_bytes.split(b"\\x00")',
  '        except OSError:',
  '          pass',
  '      if matched:',
  '        pids.add(pid)',
  '        if pgrp > 1:',
  '          pgrps.add(pgrp)',
  '    return pids, pgrps',
  '  if not os.path.isdir("/proc"):',
  '    try:',
  '      res = subprocess.run(["ps", "axeww", "-o", "pid=,pgid=,stat=,command="], capture_output=True, text=True, timeout=2)',
  '      if res.returncode == 0:',
  '        pids = set()',
  '        pgrps = set()',
  '        needle = f"E2E_RUN_TREE_ID={tree_id}" if tree_id else ""',
  '        for line in res.stdout.splitlines():',
  '          parts = line.strip().split(None, 3)',
  '          if len(parts) < 3:',
  '            continue',
  '          try:',
  '            pid = int(parts[0])',
  '            pgrp = int(parts[1])',
  '          except ValueError:',
  '            continue',
  '          stat = parts[2]',
  '          rest = parts[3] if len(parts) > 3 else ""',
  '          if pid == my_pid or "Z" in stat:',
  '            continue',
  '          matched = (pgid > 1 and pgrp == pgid) or (bool(needle) and needle in rest.split())',
  '          if matched:',
  '            pids.add(pid)',
  '            if pgrp > 1:',
  '              pgrps.add(pgrp)',
  '        return pids, pgrps',
  '    except Exception:',
  '      pass',
  '  if pgid > 1:',
  '    try:',
  '      os.killpg(pgid, 0)',
  '      return set(), {pgid}',
  '    except ProcessLookupError:',
  '      return set(), set()',
  '    except PermissionError:',
  '      return set(), {pgid}',
  '  return set(), set()',
  'def signal_tree(pids, pgrps, sig):',
  '  for g in pgrps:',
  '    try:',
  '      os.killpg(g, sig)',
  '    except OSError:',
  '      pass',
  '  for p in pids:',
  '    try:',
  '      os.kill(p, sig)',
  '    except OSError:',
  '      pass',
  'def collect_all_live(watched):',
  '  all_pids = set()',
  '  all_pgrps = set()',
  '  for pgid, tree_id in list(watched.items()):',
  '    pids, pgrps = find_live_tree_procs(pgid, tree_id)',
  '    all_pids.update(pids)',
  '    all_pgrps.update(pgrps)',
  '  return all_pids, all_pgrps',
  'def drain_watched_pgids(watched, grace_sec):',
  '  pids, pgrps = collect_all_live(watched)',
  '  if not pids and not pgrps:',
  '    return',
  '  signal_tree(pids, pgrps, signal.SIGTERM)',
  '  deadline = time.monotonic() + grace_sec',
  '  while time.monotonic() < deadline:',
  '    pids, pgrps = collect_all_live(watched)',
  '    if not pids and not pgrps:',
  '      return',
  '    time.sleep(0.025)',
  '  signal_tree(pids, pgrps, signal.SIGKILL)',
  '  hard_deadline = time.monotonic() + 5.0',
  '  while time.monotonic() < hard_deadline:',
  '    pids, pgrps = collect_all_live(watched)',
  '    if not pids and not pgrps:',
  '      return',
  '    signal_tree(pids, pgrps, signal.SIGKILL)',
  '    time.sleep(0.025)',
  'def apply_watch_cmd(line, watched):',
  '  cmd = line.strip()',
  '  if cmd == "RELEASE":',
  '    return True',
  '  if cmd.startswith("WATCH "):',
  '    parts = cmd.split()',
  '    if len(parts) >= 2:',
  '      try:',
  '        pgid = int(parts[1])',
  '        tree_id = parts[2] if len(parts) >= 3 else ""',
  '        if pgid > 1:',
  '          watched[pgid] = tree_id',
  '        sys.stdout.write(f"WATCHED {pgid}\\n")',
  '        sys.stdout.flush()',
  '      except ValueError:',
  '        pass',
  '  elif cmd.startswith("UNWATCH "):',
  '    parts = cmd.split()',
  '    if len(parts) >= 2:',
  '      try:',
  '        watched.pop(int(parts[1]), None)',
  '      except ValueError:',
  '        pass',
  '  return False',
];

const FLOCK_HOLDER_PY = [
  'import fcntl, os, signal, stat, subprocess, sys, time',
  'signal.signal(signal.SIGINT, signal.SIG_IGN)',
  'if hasattr(signal, "SIGHUP"):',
  '  signal.signal(signal.SIGHUP, signal.SIG_IGN)',
  ...PYTHON_DRAIN_HELPERS,
  'path, token = sys.argv[1], sys.argv[2]',
  'grace_ms = max(50, min(30000, int(os.environ.get("E2E_SUPERVISOR_GRACE_MS", "5000"))))',
  'release_timeout_sec = max(0.1, min(30.0, int(os.environ.get("E2E_PG_RELEASE_TIMEOUT_MS", "5000")) / 1000.0))',
  'flags = os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0)',
  'fd = os.open(path, flags, 0o600)',
  'st = os.fstat(fd)',
  'if not stat.S_ISREG(st.st_mode) or (hasattr(os, "getuid") and st.st_uid != os.getuid()):',
  '  os.close(fd)',
  '  sys.exit(2)',
  'fcntl.flock(fd, fcntl.LOCK_EX)',
  'os.ftruncate(fd, 0)',
  'os.lseek(fd, 0, os.SEEK_SET)',
  'os.write(fd, token.encode("utf-8"))',
  'os.fsync(fd)',
  'sys.stdout.write("LOCKED\\n")',
  'sys.stdout.flush()',
  'watched = {}',
  'clean_release = False',
  'buf = b""',
  'while True:',
  '  chunk = os.read(0, 4096)',
  '  if not chunk:',
  '    if buf.strip():',
  '      if apply_watch_cmd(buf.decode("utf-8", "ignore"), watched):',
  '        clean_release = True',
  '    break',
  '  buf += chunk',
  '  while b"\\n" in buf:',
  '    raw, buf = buf.split(b"\\n", 1)',
  '    if apply_watch_cmd(raw.decode("utf-8", "ignore"), watched):',
  '      clean_release = True',
  '      break',
  '  if clean_release:',
  '    break',
  'if not clean_release:',
  '  drain_watched_pgids(watched, grace_ms / 1000.0)',
  '  sys.exit(1)',
  'sys.stdout.write("RELEASED\\n")',
  'sys.stdout.flush()',
].join('\n');

const PG_LOCK_HOLDER_PY = [
  'import json, os, select, signal, subprocess, sys, time',
  'signal.signal(signal.SIGINT, signal.SIG_IGN)',
  'if hasattr(signal, "SIGHUP"):',
  '  signal.signal(signal.SIGHUP, signal.SIG_IGN)',
  ...PYTHON_DRAIN_HELPERS,
  'cfg = json.loads(sys.argv[1])',
  'grace_ms = max(50, min(30000, int(os.environ.get("E2E_SUPERVISOR_GRACE_MS", "5000"))))',
  'release_timeout_sec = max(0.1, min(30.0, int(os.environ.get("E2E_PG_RELEASE_TIMEOUT_MS", "5000")) / 1000.0))',
  'proc = subprocess.Popen(["psql", *cfg["psqlArgs"]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)',
  'sql_lines = [f"SET statement_timeout = \'{int(cfg[\'timeoutMs\'])}ms\';"]',
  'for k1, k2 in cfg["keys"]:',
  '  sql_lines.append(f"SELECT pg_advisory_lock({int(k1)}, {int(k2)});")',
  'sql_lines.append("RESET statement_timeout;")',
  'sql_lines.append("SELECT \'PG_LOCKED\';")',
  'try:',
  '  proc.stdin.write(("\\n".join(sql_lines) + "\\n").encode("utf-8"))',
  '  proc.stdin.flush()',
  'except OSError:',
  '  err = proc.stderr.read().decode("utf-8", "ignore")',
  '  sys.stderr.write(err or "Failed to write advisory lock SQL\\n")',
  '  sys.exit(1)',
  'locked = False',
  'while True:',
  '  line = proc.stdout.readline()',
  '  if not line:',
  '    break',
  '  if line.strip() == b"PG_LOCKED":',
  '    locked = True',
  '    break',
  'if not locked:',
  '  err = proc.stderr.read().decode("utf-8", "ignore")',
  '  sys.stderr.write(err or "Failed to acquire PostgreSQL advisory lock\\n")',
  '  sys.exit(1)',
  'sys.stdout.write("LOCKED\\n")',
  'sys.stdout.flush()',
  'watched = {}',
  'clean_release = False',
  'in_buf = b""',
  'pg_buf = b""',
  'pending_ping_at = 0.0',
  'next_ping_at = time.monotonic() + 1.0',
  'pg_fd = proc.stdout.fileno()',
  'while True:',
  '  now = time.monotonic()',
  '  wait_sec = max(0.05, min(1.0, next_ping_at - now))',
  '  rlist, _, _ = select.select([0, pg_fd], [], [], wait_sec)',
  '  if pg_fd in rlist:',
  '    chunk = os.read(pg_fd, 4096)',
  '    if not chunk:',
  '      err = proc.stderr.read().decode("utf-8", "ignore")',
  '      if err:',
  '        sys.stderr.write(err)',
  '      sys.exit(2)',
  '    pg_buf += chunk',
  '    if b"PING\\n" in pg_buf:',
  '      pending_ping_at = 0.0',
  '      pg_buf = b""',
  '  if 0 in rlist:',
  '    chunk = os.read(0, 4096)',
  '    if not chunk:',
  '      if in_buf.strip():',
  '        if apply_watch_cmd(in_buf.decode("utf-8", "ignore"), watched):',
  '          clean_release = True',
  '      break',
  '    in_buf += chunk',
  '    while b"\\n" in in_buf:',
  '      raw, in_buf = in_buf.split(b"\\n", 1)',
  '      if apply_watch_cmd(raw.decode("utf-8", "ignore"), watched):',
  '        clean_release = True',
  '        break',
  '    if clean_release:',
  '      break',
  '  now = time.monotonic()',
  '  if pending_ping_at > 0 and (now - pending_ping_at) > 5.0:',
  '    proc.kill()',
  '    sys.stderr.write("PostgreSQL advisory lock keepalive timed out\\n")',
  '    sys.exit(2)',
  '  if now >= next_ping_at:',
  '    next_ping_at = now + 1.0',
  '    if pending_ping_at == 0.0:',
  '      try:',
  '        proc.stdin.write(b"SELECT \'PING\';\\n")',
  '        proc.stdin.flush()',
  '        pending_ping_at = now',
  '      except OSError:',
  '        sys.stderr.write("PostgreSQL advisory lock session disconnected\\n")',
  '        sys.exit(2)',
  'if not clean_release:',
  '  drain_watched_pgids(watched, grace_ms / 1000.0)',
  '  try:',
  '    proc.stdin.close()',
  '  except OSError:',
  '    pass',
  '  try:',
  '    proc.wait(timeout=3)',
  '  except Exception:',
  '    proc.kill()',
  '  sys.exit(1)',
  'if proc.poll() is not None:',
  '  err = proc.stderr.read().decode("utf-8", "ignore")',
  '  sys.stderr.write(err or f"PostgreSQL advisory lock session exited early ({proc.returncode})\\n")',
  '  sys.exit(proc.returncode or 2)',
  'try:',
  '  proc.stdin.write(b"SELECT \'PG_RELEASE_OK\';\\n\\\\q\\n")',
  '  proc.stdin.flush()',
  '  proc.stdin.close()',
  'except OSError:',
  '  err = proc.stderr.read().decode("utf-8", "ignore")',
  '  sys.stderr.write(err or "PostgreSQL advisory lock session lost before release\\n")',
  '  sys.exit(2)',
  'release_deadline = time.monotonic() + release_timeout_sec',
  'rem_out = b""',
  'eof = False',
  'while not eof:',
  '  remaining = release_deadline - time.monotonic()',
  '  if remaining <= 0:',
  '    break',
  '  rlist, _, _ = select.select([pg_fd], [], [], remaining)',
  '  if not rlist:',
  '    break',
  '  chunk = os.read(pg_fd, 4096)',
  '  if not chunk:',
  '    eof = True',
  '    break',
  '  rem_out += chunk',
  'rc = None',
  'if eof:',
  '  rem_wait = max(0.05, release_deadline - time.monotonic())',
  '  try:',
  '    rc = proc.wait(timeout=rem_wait)',
  '  except Exception:',
  '    rc = None',
  'if rc is None:',
  '  proc.kill()',
  '  try:',
  '    proc.wait(timeout=2)',
  '  except Exception:',
  '    pass',
  '  sys.stderr.write("PostgreSQL advisory lock session timed out during release\\n")',
  '  sys.exit(2)',
  'if rc != 0 or b"PG_RELEASE_OK" not in (pg_buf + rem_out):',
  '  err = proc.stderr.read().decode("utf-8", "ignore")',
  '  sys.stderr.write(err or f"PostgreSQL advisory lock release verification failed (rc={rc})\\n")',
  '  sys.exit(rc if rc != 0 else 2)',
  'sys.stdout.write("RELEASED\\n")',
  'sys.stdout.flush()',
].join('\n');

export function sanitizePgChildEnv(env, pg) {
  const clean = { ...env };

  for (const key of STRIPPED_PG_TARGET_ENV_KEYS) {
    delete clean[key];
  }

  if (pg?.password) {
    clean.PGPASSWORD = pg.password;
  } else {
    delete clean.PGPASSWORD;
  }

  return clean;
}

export function pgAdvisoryKeyPair(resourceKey) {
  const digest = createHash('sha256').update(`tezaccount:e2e:pg-lock:${resourceKey}`).digest();

  return [digest.readInt32BE(0), digest.readInt32BE(4)];
}

function collectLockHandles(signal, out = new Set()) {
  if (!signal) {
    return out;
  }

  const parents = COMBINED_PARENTS.get(signal);

  if (parents) {
    for (const parent of parents) {
      collectLockHandles(parent, out);
    }

    return out;
  }

  const handles = LOCK_HANDLES.get(signal);

  if (handles) {
    for (const handle of handles) {
      out.add(handle);
    }
  }

  return out;
}

export function hasActiveLockHandles(signal) {
  return collectLockHandles(signal).size > 0;
}

export function registerLockChildPgid(signal, pgid, treeId = '') {
  if (!signal || !pgid || pgid <= 1) {
    return Promise.resolve();
  }

  const handles = collectLockHandles(signal);

  if (handles.size === 0) {
    return Promise.resolve();
  }

  return Promise.all([...handles].map(handle => handle.watchPgid?.(pgid, treeId) ?? Promise.resolve())).then(() => {});
}

export function unregisterLockChildPgid(signal, pgid) {
  if (!signal || !pgid || pgid <= 1) {
    return;
  }

  for (const handle of collectLockHandles(signal)) {
    handle.unwatchPgid?.(pgid);
  }
}

export function combineLockSignals(signals) {
  const valid = signals.filter(Boolean);
  const merged = AbortSignal.any(valid);

  COMBINED_PARENTS.set(merged, valid);

  return merged;
}

export function trackLockCleanup(signal, promise) {
  if (!signal) {
    return;
  }

  const parents = COMBINED_PARENTS.get(signal);

  if (parents) {
    for (const parent of parents) {
      trackLockCleanup(parent, promise);
    }

    return;
  }

  const bucket = LOCK_CLEANUPS.get(signal);

  if (!bucket) {
    return;
  }

  bucket.add(promise);
  promise.then(() => {
    bucket.delete(promise);
  }, () => {
    /* Retain failed containment promise for drainSignalCleanups */
  });
}

const FLOCK_CHECK_PY = [
  'import errno, fcntl, os, stat, sys',
  'path, expected = sys.argv[1], sys.argv[2]',
  'try:',
  '  fd = os.open(path, os.O_RDWR | getattr(os, "O_NOFOLLOW", 0))',
  'except OSError:',
  '  sys.exit(1)',
  'st = os.fstat(fd)',
  'if not stat.S_ISREG(st.st_mode) or (hasattr(os, "getuid") and st.st_uid != os.getuid()):',
  '  os.close(fd)',
  '  sys.exit(1)',
  'try:',
  '  fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)',
  '  fcntl.flock(fd, fcntl.LOCK_UN)',
  '  sys.exit(1)',
  'except OSError as e:',
  '  if e.errno not in (errno.EWOULDBLOCK, errno.EAGAIN):',
  '    sys.exit(1)',
  'data = os.read(fd, 256).decode("utf-8", "ignore").strip()',
  'sys.exit(0 if data == expected else 1)',
].join('\n');

function shQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

export function canonicalLockHost(host) {
  const trimmed = host.trim().toLowerCase().replace(/\.$/, '');
  let normalized = trimmed;

  if (trimmed) {
    const urlHost = trimmed.includes(':') && !trimmed.startsWith('[') ? `[${trimmed}]` : trimmed;

    try {
      normalized = new URL(`http://${urlHost}/`).hostname.replace(/\.$/, '');
    } catch {
      /* Preserve raw host */
    }
  }

  const mappedV4 = normalized.match(/^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/);

  if (mappedV4) {
    const hi = parseInt(mappedV4[1], 16);
    const lo = parseInt(mappedV4[2], 16);

    normalized = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  }

  return (
    normalized === 'localhost'
    || normalized === '[::1]'
    || normalized === '0.0.0.0'
    || normalized === '[::]'
  )
    ? '127.0.0.1'
    : normalized;
}

export function normalizePort(port) {
  return String(Number(port));
}

export function dbLockKey(pg, dbName) {
  return `db:${canonicalLockHost(pg.host)}:${normalizePort(pg.port)}:${dbName}`;
}

export function roleLockKey(pg, roleName) {
  return `role:${canonicalLockHost(pg.host)}:${normalizePort(pg.port)}:${roleName}`;
}

function sharedLockDir() {
  if (process.platform === 'win32') {
    return tmpdir();
  }

  const baseDir = existsSync('/tmp') ? '/tmp' : tmpdir();
  const uid = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
  const dir = join(baseDir, `tezaccount-e2e-locks-${uid}`);

  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  const st = lstatSync(dir);

  if (!st.isDirectory() || st.isSymbolicLink() || (typeof process.getuid === 'function' && st.uid !== process.getuid())) {
    throw new Error(`Unsafe E2E lock directory: ${dir}`);
  }

  return dir;
}

export function lockFilePath(key) {
  const lockId = createHash('sha256').update(key).digest('hex').slice(0, 16);

  return join(sharedLockDir(), `tezaccount-e2e-${lockId}.flock`);
}

export function templateRecoveryPath(pg) {
  const id = createHash('sha256')
    .update(`${canonicalLockHost(pg.host)}:${normalizePort(pg.port)}:${pg.baseDb}`)
    .digest('hex')
    .slice(0, 16);

  return join(sharedLockDir(), `tezaccount-e2e-recovery-${id}.json`);
}

export function readTemplateRecoveryJournal(pg) {
  const path = templateRecoveryPath(pg);

  if (!existsSync(path)) {
    return null;
  }

  let st;

  try {
    st = lstatSync(path);
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null;
    }

    throw new Error(`Corrupt or unreadable template recovery journal (${path}): ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!st.isFile() || st.isSymbolicLink() || (typeof process.getuid === 'function' && st.uid !== process.getuid())) {
    throw new Error(`Refusing untrusted or non-regular template recovery journal (${path})`);
  }

  let parsed;

  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`Corrupt or unreadable template recovery journal (${path}): ${err instanceof Error ? err.message : String(err)}`);
  }

  if (
    !parsed
    || typeof parsed !== 'object'
    || typeof parsed.stageDb !== 'string'
    || !parsed.stageDb
    || typeof parsed.backupDb !== 'string'
    || !parsed.backupDb
    || typeof parsed.appRole !== 'string'
    || !parsed.appRole
    || typeof parsed.authRole !== 'string'
    || !parsed.authRole
  ) {
    throw new Error(`Corrupt or incomplete template recovery journal (${path})`);
  }

  return parsed;
}

export function writeTemplateRecoveryJournal(pg, data) {
  const path = templateRecoveryPath(pg);
  const tmpPath = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;

  writeFileSync(tmpPath, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
  renameSync(tmpPath, path);
}

export function clearTemplateRecoveryJournal(pg) {
  rmSync(templateRecoveryPath(pg), { force: true });
}

function hashDirectory(hash, absDir, relPrefix) {
  if (!existsSync(absDir)) {
    return;
  }

  const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const absPath = join(absDir, entry.name);
    const relPath = `${relPrefix}/${entry.name}`;

    if (entry.isDirectory()) {
      hashDirectory(hash, absPath, relPath);
    } else if (entry.isFile()) {
      hash.update(relPath).update('\0').update(readFileSync(absPath)).update('\0');
    }
  }
}

export function computeDbSchemaHash(root, roleContract = {}) {
  const hash = createHash('sha256');
  const worktreeId = createHash('sha256').update(root).digest('hex').slice(0, 8);
  const appRole = roleContract.appRole ?? `tezaccount_e2e_app_${worktreeId}`;
  const authRole = roleContract.authRole ?? `tezaccount_e2e_auth_${worktreeId}`;
  const appPwHash = createHash('sha256').update(roleContract.appPassword ?? 'tezaccount_e2e_app_dev').digest('hex');
  const authPwHash = createHash('sha256').update(roleContract.authPassword ?? 'tezaccount_e2e_auth_dev').digest('hex');

  hash.update(`${BOOTSTRAP_VERSION}:${appRole}:${authRole}:${appPwHash}:${authPwHash}\0`);
  hashDirectory(hash, join(root, 'packages/db/src/schema'), 'packages/db/src/schema');
  hashDirectory(hash, join(root, 'packages/db/src/sql'), 'packages/db/src/sql');

  for (const rel of ['packages/db/drizzle.config.ts', 'packages/db/package.json']) {
    const abs = join(root, rel);

    if (existsSync(abs)) {
      hash.update(`${rel}\0`).update(readFileSync(abs)).update('\0');
    }
  }

  const lockPath = join(root, 'pnpm-lock.yaml');

  if (existsSync(lockPath)) {
    const drizzleLines = readFileSync(lockPath, 'utf8')
      .split('\n')
      .filter(line => /drizzle-(?:kit|orm)/.test(line))
      .join('\n');

    hash.update('drizzle-lock\0').update(drizzleLines).update('\0');
  }

  return hash.digest('hex');
}

export function detectDockerPg(containerOverride) {
  const candidates = containerOverride ? [containerOverride] : DEFAULT_CONTAINERS;

  for (const container of candidates) {
    if (!SAFE_IDENT_RE.test(container)) {
      continue;
    }

    const portRes = spawnSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' });

    if (portRes.status !== 0) {
      continue;
    }

    const match = portRes.stdout.match(/:(\d+)\s*$/m);

    if (!match) {
      continue;
    }

    const inspectRes = spawnSync(
      'docker',
      ['inspect', '--format', '{{range .Config.Env}}{{println .}}{{end}}', container],
      { encoding: 'utf8' },
    );
    let user = 'postgres';
    let password;

    if (inspectRes.status === 0) {
      for (const line of inspectRes.stdout.split('\n')) {
        if (line.startsWith('POSTGRES_USER=')) {
          user = line.slice('POSTGRES_USER='.length).trim() || user;
        } else if (line.startsWith('POSTGRES_PASSWORD=')) {
          password = line.slice('POSTGRES_PASSWORD='.length).trim() || undefined;
        }
      }
    }

    return { container, port: normalizePort(match[1]), user, password };
  }

  return null;
}

function normalizeUrlQuery(rawQuery) {
  if (!rawQuery) {
    return '';
  }

  const prefixed = rawQuery.startsWith('?') ? rawQuery : `?${rawQuery}`;

  if (/[\s\r\n]/.test(prefixed)) {
    throw new Error(`Invalid E2E Postgres query string: ${rawQuery}`);
  }

  const parsed = new URL(`postgresql://127.0.0.1:5432/db${prefixed}`);

  for (const key of parsed.searchParams.keys()) {
    if (FORBIDDEN_PG_QUERY_KEYS.has(key.toLowerCase())) {
      throw new Error(`Refusing target-overriding Postgres query parameter '${key}' in E2E URL`);
    }
  }

  return parsed.search;
}

function canonicalQueryKey(rawQuery) {
  if (!rawQuery) {
    return '';
  }

  const normalized = normalizeUrlQuery(rawQuery);
  const params = Array.from(new URL(`postgresql://127.0.0.1:5432/db${normalized}`).searchParams.entries());

  params.sort(([ak, av], [bk, bv]) => ak.localeCompare(bk) || av.localeCompare(bv));

  return new URLSearchParams(params).toString();
}

function parseUrlSafe(raw) {
  if (!raw) {
    return null;
  }

  try {
    const parsed = new URL(raw);

    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null;
    }

    if (!parsed.hostname) {
      return null;
    }

    return {
      host: parsed.hostname,
      port: parsed.port ? normalizePort(parsed.port) : undefined,
      user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      dbName: parsed.pathname.replace(/^\//, '') || undefined,
      search: parsed.search || '',
    };
  } catch {
    return null;
  }
}

function assertUrlMatches(label, rawUrl, expected) {
  const parsed = parseUrlSafe(rawUrl);
  const parsedPort = parsed?.port ?? '5432';
  const normParsedHost = parsed?.host ? canonicalLockHost(parsed.host) : undefined;
  const normHost = canonicalLockHost(expected.host);
  let normParsedQuery = '';

  try {
    normParsedQuery = parsed ? canonicalQueryKey(parsed.search) : '';
  } catch {
    throw new Error(`Conflicting ${label} override contains forbidden target query parameters`);
  }

  const normExpectedQuery = canonicalQueryKey(expected.urlQuery ?? '');

  if (
    !parsed
    || normParsedHost !== normHost
    || parsedPort !== expected.port
    || parsed.dbName !== expected.dbName
    || parsed.user !== expected.user
    || (parsed.password !== undefined && parsed.password !== expected.password)
    || normParsedQuery !== normExpectedQuery
  ) {
    throw new Error(`Conflicting ${label} override does not match resolved E2E Postgres target`);
  }
}

export function resolvePgTarget(env, options = {}) {
  const root = options.root ?? process.cwd();
  const detectDocker = options.detectDocker ?? detectDockerPg;
  let adminUrl = null;

  if (env.DATABASE_ADMIN_URL) {
    adminUrl = parseUrlSafe(env.DATABASE_ADMIN_URL);

    if (!adminUrl) {
      throw new Error('Invalid DATABASE_ADMIN_URL: must be a valid postgres:// or postgresql:// URL with a hostname');
    }
  }

  const docker = detectDocker(env.E2E_PG_CONTAINER);
  const worktreeId = createHash('sha256').update(root).digest('hex').slice(0, 8);
  const defaultE2ePort = String(4100 + (parseInt(worktreeId, 16) % 900));
  const host = env.E2E_PG_HOST ?? adminUrl?.host ?? '127.0.0.1';
  const rawPort = env.E2E_PG_PORT ?? adminUrl?.port ?? (!env.E2E_PG_HOST && !adminUrl?.host && docker ? docker.port : '5432');
  const rawE2ePort = env.E2E_PORT ?? defaultE2ePort;

  if (!/^\d+$/.test(rawPort) || !/^\d+$/.test(rawE2ePort)) {
    throw new Error(`Invalid numeric E2E port: pg=${rawPort}, web=${rawE2ePort}`);
  }

  const portNum = Number(rawPort);
  const e2ePortNum = Number(rawE2ePort);
  const port = String(portNum);
  const e2ePort = String(e2ePortNum);
  const isLoopback = canonicalLockHost(host) === '127.0.0.1';
  const targetsDocker = Boolean(docker && isLoopback && port === normalizePort(docker.port));
  const superUser = env.E2E_PG_SUPER ?? adminUrl?.user ?? (targetsDocker ? docker.user : (env.USER || 'postgres'));
  const password = env.PGPASSWORD ?? adminUrl?.password ?? (targetsDocker ? docker.password : undefined);
  const baseDb = env.E2E_BASE_DB ?? `tezaccount_e2e_base_${worktreeId}`;
  const runDb = env.E2E_DB_NAME ?? `tezaccount_e2e_pw_${worktreeId}`;
  const appRole = env.E2E_APP_ROLE ?? `tezaccount_e2e_app_${worktreeId}`;
  const authRole = env.E2E_AUTH_ROLE ?? `tezaccount_e2e_auth_${worktreeId}`;
  const appPassword = env.E2E_APP_PASSWORD ?? 'tezaccount_e2e_app_dev';
  const authPassword = env.E2E_AUTH_PASSWORD ?? 'tezaccount_e2e_auth_dev';

  if (!E2E_BASE_DB_RE.test(baseDb) || baseDb.length > 63 || !E2E_DB_RE.test(runDb) || runDb.length > 63) {
    throw new Error(`Refusing non-E2E or oversized (>63) database name: ${baseDb} / ${runDb}`);
  }

  if (baseDb === runDb || E2E_BASE_PREFIX_RE.test(runDb) || E2E_TEMP_PREFIX_RE.test(runDb) || E2E_TEMP_PREFIX_RE.test(baseDb)) {
    throw new Error(`E2E_BASE_DB (tezaccount_e2e_base*) and E2E_DB_NAME must be disjoint and avoid reserved temp prefixes: ${baseDb} / ${runDb}`);
  }

  if (!E2E_ROLE_RE.test(appRole) || !E2E_ROLE_RE.test(authRole) || appRole === authRole) {
    throw new Error(`Refusing non-E2E or identical role names: ${appRole} / ${authRole}`);
  }

  if (!appPassword || !authPassword || /[\r\n]/.test(appPassword) || /[\r\n]/.test(authPassword)) {
    throw new Error('E2E role passwords must be non-empty single-line strings');
  }

  if (
    !SAFE_HOST_RE.test(host)
    || portNum < 1
    || portNum > 65535
    || !SAFE_PG_USER_RE.test(superUser)
    || e2ePortNum < 1
    || e2ePortNum > 65535
  ) {
    throw new Error(`Invalid E2E Postgres connection parameters: ${superUser}@${host}:${port} (web port ${e2ePort})`);
  }

  const urlQuery = normalizeUrlQuery(env.E2E_PG_QUERY || adminUrl?.search || '');
  const appUrl = `postgresql://${appRole}:${encodeURIComponent(appPassword)}@${host}:${port}/${runDb}${urlQuery}`;
  const authUrl = `postgresql://${authRole}:${encodeURIComponent(authPassword)}@${host}:${port}/${runDb}${urlQuery}`;

  if (env.E2E_DATABASE_URL) {
    assertUrlMatches('E2E_DATABASE_URL', env.E2E_DATABASE_URL, { host, port, dbName: runDb, user: appRole, password: appPassword, urlQuery });
  }

  if (env.E2E_DATABASE_AUTH_URL) {
    assertUrlMatches('E2E_DATABASE_AUTH_URL', env.E2E_DATABASE_AUTH_URL, { host, port, dbName: runDb, user: authRole, password: authPassword, urlQuery });
  }

  return {
    host,
    port,
    superUser,
    password,
    baseDb,
    runDb,
    appRole,
    authRole,
    appPassword,
    authPassword,
    urlQuery,
    appUrl,
    authUrl,
    e2ePort,
    docker,
    targetsDocker,
  };
}

export function createToolShimsIfNeeded(pg, env) {
  const hasPsql = spawnSync('psql', ['--version'], { env, stdio: 'ignore' }).status === 0;
  const hasPnpm = spawnSync('pnpm', ['--version'], { env, stdio: 'ignore' }).status === 0;

  if (hasPsql && hasPnpm) {
    return null;
  }

  if (!hasPsql && !pg.targetsDocker) {
    throw new Error(
      `psql not found on PATH and ${pg.host}:${pg.port} does not match Docker container ${pg.docker?.container ?? 'none'} (port ${pg.docker?.port ?? 'none'})`,
    );
  }

  const binDir = mkdtempSync(join(tmpdir(), 'tezaccount-e2e-bin-'));

  try {
    if (!hasPsql && pg.docker) {
      const escapedHostPort = `${pg.host}:${pg.port}`.replace(/[[\]]/g, '\\$&');
      const psqlScript = [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        'args=()',
        'skip=0',
        'for arg in "$@"; do',
        '  if [[ "$skip" -eq 1 ]]; then skip=0; continue; fi',
        '  if [[ "$arg" == "-h" || "$arg" == "-p" ]]; then skip=1; continue; fi',
        '  if [[ "$arg" == postgresql://* ]]; then',
        `    arg="\${arg/${escapedHostPort}/127.0.0.1:5432}"`,
        '  fi',
        '  args+=("$arg")',
        'done',
        'docker_args=(-i)',
        'if [[ -n "${PGPASSWORD:-}" ]]; then docker_args+=(-e PGPASSWORD); fi',
        `exec docker exec "\${docker_args[@]}" ${shQuote(pg.docker.container)} psql "\${args[@]}"`,
        '',
      ].join('\n');

      writeFileSync(join(binDir, 'psql'), psqlScript, 'utf8');
      chmodSync(join(binDir, 'psql'), 0o755);
    }

    if (!hasPnpm) {
      const execLine = env.npm_execpath && existsSync(env.npm_execpath) && env.npm_execpath.includes('pnpm')
        ? `exec ${shQuote(process.execPath)} ${shQuote(env.npm_execpath)} "$@"`
        : 'exec npx --yes pnpm@10.0.0 "$@"';

      writeFileSync(join(binDir, 'pnpm'), `#!/usr/bin/env bash\nset -euo pipefail\n${execLine}\n`, 'utf8');
      chmodSync(join(binDir, 'pnpm'), 0o755);
    }

    return binDir;
  } catch (err) {
    try {
      rmSync(binDir, { recursive: true, force: true });
    } catch {
      /* Preserve original shim creation failure */
    }

    throw err;
  }
}

function acquireOsLock(key, timeoutMs = 180_000, externalSignal = null) {
  if (externalSignal?.aborted) {
    return Promise.reject(externalSignal.reason);
  }

  const path = lockFilePath(key);
  const token = `${process.pid}-${randomBytes(8).toString('hex')}`;

  return new Promise((resolveLock, rejectLock) => {
    const child = spawn('python3', ['-c', FLOCK_HOLDER_PY, path, token], {
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const abortController = new AbortController();

    child.stdin.on('error', () => {});

    let stdout = '';
    let stderr = '';
    let settled = false;
    let releasing = false;
    let sawReleased = false;
    let triggerLost = () => {};
    const lost = new Promise((_, rejectLost) => {
      triggerLost = rejectLost;
    });

    lost.catch(() => {});

    const notifyLockLost = detail => {
      if (abortController.signal.aborted) {
        return;
      }

      const lossErr = new Error(`OS E2E lock '${key}' lost unexpectedly (${detail})`);

      abortController.abort(lossErr);
      triggerLost(lossErr);
    };

    const onExternalAbort = () => {
      if (!settled) {
        settled = true;
        releasing = true;
        clearTimeout(timer);
        child.kill('SIGKILL');
        rejectLock(externalSignal.reason);
      }
    };

    const clearAcquireWatchers = () => {
      clearTimeout(timer);

      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    };

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        releasing = true;
        clearAcquireWatchers();
        child.kill('SIGKILL');
        rejectLock(new Error(`Timed out waiting for OS E2E lock (${key}) at ${path}`));
      }
    }, timeoutMs);

    if (externalSignal) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let lineBuf = '';
    const watchResolvers = new Map();
    const resolveAllWatchers = () => {
      for (const resolvers of watchResolvers.values()) {
        for (const fn of resolvers) {
          fn();
        }
      }

      watchResolvers.clear();
    };

    child.stdout.on('data', chunk => {
      stdout += chunk;
      lineBuf += chunk;

      while (lineBuf.includes('\n')) {
        const nl = lineBuf.indexOf('\n');
        const line = lineBuf.slice(0, nl).trim();

        lineBuf = lineBuf.slice(nl + 1);

        if (line === 'RELEASED') {
          sawReleased = true;
        } else if (line.startsWith('WATCHED ')) {
          const ackPgid = Number(line.slice(8));
          const list = watchResolvers.get(ackPgid);

          if (list) {
            watchResolvers.delete(ackPgid);

            for (const fn of list) {
              fn();
            }
          }
        }
      }

      if (!settled && stdout.includes('LOCKED\n')) {
        settled = true;
        clearAcquireWatchers();
        resolveLock({
          child,
          token,
          key,
          pid: child.pid,
          signal: abortController.signal,
          lost,
          isReleasedCleanly() {
            return sawReleased;
          },
          markReleasing() {
            releasing = true;
          },
          notifyPrematureExit(detail) {
            notifyLockLost(detail);
          },
          detachForExit() {
            child.unref?.();
            child.stdin?.unref?.();
            child.stdout?.unref?.();
            child.stderr?.unref?.();
          },
          watchPgid(pgid, treeId = '') {
            if (releasing || child.exitCode !== null || child.signalCode !== null) {
              return Promise.resolve();
            }

            return new Promise(resolveAck => {
              const list = watchResolvers.get(pgid) ?? [];

              list.push(resolveAck);
              watchResolvers.set(pgid, list);

              try {
                child.stdin.write(treeId ? `WATCH ${pgid} ${treeId}\n` : `WATCH ${pgid}\n`);
              } catch {
                watchResolvers.delete(pgid);
                resolveAck();
              }
            });
          },
          unwatchPgid(pgid) {
            if (!releasing && child.exitCode === null && child.signalCode === null) {
              try {
                child.stdin.write(`UNWATCH ${pgid}\n`);
              } catch {
                /* Lock helper closed */
              }
            }
          },
        });
      }
    });
    child.stderr.on('data', chunk => {
      stderr += chunk;
    });
    child.on('error', err => {
      resolveAllWatchers();

      if (!settled) {
        settled = true;
        clearAcquireWatchers();
        rejectLock(err);
      } else if (!releasing) {
        notifyLockLost(err instanceof Error ? err.message : String(err));
      }
    });
    child.on('exit', (code, sig) => {
      resolveAllWatchers();

      if (!settled) {
        settled = true;
        clearAcquireWatchers();
        rejectLock(new Error(`OS E2E lock helper exited (${code}) for ${key}: ${stderr.trim()}`));
      } else if (!releasing) {
        notifyLockLost(`exit code ${code ?? 'null'}, signal ${sig ?? 'none'}${stderr.trim() ? `: ${stderr.trim()}` : ''}`);
      }
    });
    child.on('close', (code, sig) => {
      resolveAllWatchers();

      if (settled && (!sawReleased || code !== 0 || sig !== null)) {
        notifyLockLost(`exit code ${code ?? 'null'}, signal ${sig ?? 'none'}${stderr.trim() ? `: ${stderr.trim()}` : ''}`);
      }
    });
  });
}

function releaseOsLock(handle) {
  const { child } = handle;

  if (child.exitCode !== null || child.signalCode !== null) {
    if (!handle.isReleasedCleanly() || child.exitCode !== 0 || child.signalCode !== null) {
      handle.notifyPrematureExit(`exit code ${child.exitCode ?? 'null'}, signal ${child.signalCode ?? 'none'}`);
    }

    return Promise.resolve();
  }

  handle.markReleasing();

  const rawTimeout = Number(process.env.E2E_PG_RELEASE_TIMEOUT_MS || 5_000);
  const releaseBudgetMs = Math.max(1_000, Math.min(35_000, (Number.isFinite(rawTimeout) ? rawTimeout : 5_000) + 2_000));

  return new Promise(resolveClose => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        clearTimeout(killTimer);
        clearTimeout(giveUpTimer);
        resolveClose();
      }
    };
    let giveUpTimer = null;
    const killTimer = setTimeout(() => {
      handle.notifyPrematureExit('release timed out');
      killHelperGroup(child, 'SIGKILL');
      giveUpTimer = setTimeout(finish, 2_000);
    }, releaseBudgetMs);

    child.once('close', finish);

    try {
      child.stdin.end('RELEASE\n');
    } catch {
      child.kill('SIGTERM');
    }
  });
}

export function isLockHeldByToken(key, token) {
  if (!token) {
    return false;
  }

  const res = spawnSync('python3', ['-c', FLOCK_CHECK_PY, lockFilePath(key), token], {
    stdio: 'ignore',
  });

  return res.status === 0;
}

async function drainSignalCleanups(signal) {
  const bucket = LOCK_CLEANUPS.get(signal);

  if (!bucket || bucket.size === 0) {
    return [];
  }

  const settled = await Promise.allSettled([...bucket]);

  return settled
    .filter(item => item.status === 'rejected')
    .map(item => item.reason);
}

function formatContainmentError(failures, primaryErr) {
  const detail = failures.map(err => (err instanceof Error ? err.message : String(err))).join('; ');

  if (primaryErr) {
    const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);

    return new Error(`${primaryMsg} (containment failure: ${detail})`);
  }

  return new Error(`Containment failure: ${detail}`);
}

export async function withFileLock(key, fn, timeoutMs = 180_000, externalSignal = null) {
  const handle = await acquireOsLock(key, timeoutMs, externalSignal);
  const scopeAbort = new AbortController();
  let primaryErr = null;
  let containmentFailures = [];
  let result;

  LOCK_CLEANUPS.set(scopeAbort.signal, new Set());
  LOCK_HANDLES.set(scopeAbort.signal, new Set([handle]));

  const onHandleAbort = () => {
    if (!scopeAbort.signal.aborted) {
      scopeAbort.abort(handle.signal.reason);
    }
  };
  let rejectExternal = () => {};
  const externalLost = new Promise((_, rejectExt) => {
    rejectExternal = rejectExt;
  });

  externalLost.catch(() => {});

  const onExternalAbort = () => {
    if (!scopeAbort.signal.aborted) {
      scopeAbort.abort(externalSignal.reason);
    }

    rejectExternal(externalSignal.reason);
  };

  if (handle.signal.aborted) {
    onHandleAbort();
  } else {
    handle.signal.addEventListener('abort', onHandleAbort, { once: true });
  }

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    if (scopeAbort.signal.aborted) {
      throw scopeAbort.signal.reason;
    }

    result = await Promise.race([
      Promise.resolve().then(() => fn(handle.token, scopeAbort.signal, handle.pid)),
      handle.lost,
      externalLost,
    ]);
  } catch (err) {
    primaryErr = err;
  } finally {
    containmentFailures = await drainSignalCleanups(scopeAbort.signal);

    if (containmentFailures.length === 0) {
      await releaseOsLock(handle);
    } else {
      handle.detachForExit?.();
    }

    handle.signal.removeEventListener('abort', onHandleAbort);

    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }

    LOCK_CLEANUPS.delete(scopeAbort.signal);
    LOCK_HANDLES.delete(scopeAbort.signal);
  }

  if (containmentFailures.length > 0) {
    throw formatContainmentError(containmentFailures, primaryErr);
  }

  if (primaryErr) {
    throw primaryErr;
  }

  if (handle.signal.aborted) {
    throw handle.signal.reason;
  }

  if (scopeAbort.signal.aborted) {
    throw scopeAbort.signal.reason;
  }

  return result;
}

export async function withFileLocks(keys, fn, timeoutMs = 180_000, externalSignal = null) {
  const tokens = {};
  const pids = {};
  const handles = [];
  const groupAbort = new AbortController();
  let primaryErr = null;
  let containmentFailures = [];
  let result;
  let rejectExternal = () => {};
  const externalLost = new Promise((_, rejectExt) => {
    rejectExternal = rejectExt;
  });

  externalLost.catch(() => {});

  const onExternalAbort = () => {
    if (!groupAbort.signal.aborted) {
      groupAbort.abort(externalSignal.reason);
    }

    rejectExternal(externalSignal.reason);
  };

  const handleSet = new Set();

  LOCK_CLEANUPS.set(groupAbort.signal, new Set());
  LOCK_HANDLES.set(groupAbort.signal, handleSet);

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    for (const key of keys) {
      if (externalSignal?.aborted) {
        throw externalSignal.reason;
      }

      const lostHandle = handles.find(h => h.signal.aborted);

      if (lostHandle) {
        throw lostHandle.signal.reason;
      }

      const handle = await acquireOsLock(key, timeoutMs, externalSignal);

      handle.signal.addEventListener('abort', () => {
        if (!groupAbort.signal.aborted) {
          groupAbort.abort(handle.signal.reason);
        }
      }, { once: true });
      handles.push(handle);
      handleSet.add(handle);
      tokens[key] = handle.token;
      pids[key] = handle.pid;
    }

    if (externalSignal?.aborted) {
      throw externalSignal.reason;
    }

    const lostHandle = handles.find(h => h.signal.aborted);

    if (lostHandle) {
      throw lostHandle.signal.reason;
    }

    result = await Promise.race([
      Promise.resolve().then(() => fn(tokens, groupAbort.signal, pids)),
      ...handles.map(h => h.lost),
      externalLost,
    ]);
  } catch (err) {
    primaryErr = err;
  } finally {
    containmentFailures = await drainSignalCleanups(groupAbort.signal);

    if (containmentFailures.length === 0) {
      for (let i = handles.length - 1; i >= 0; i -= 1) {
        await releaseOsLock(handles[i]);
      }
    } else {
      for (const h of handles) {
        h.detachForExit?.();
      }
    }

    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }

    LOCK_CLEANUPS.delete(groupAbort.signal);
    LOCK_HANDLES.delete(groupAbort.signal);
  }

  if (containmentFailures.length > 0) {
    throw formatContainmentError(containmentFailures, primaryErr);
  }

  if (primaryErr) {
    throw primaryErr;
  }

  const lostAfterRelease = handles.find(h => h.signal.aborted);

  if (lostAfterRelease) {
    throw lostAfterRelease.signal.reason;
  }

  if (groupAbort.signal.aborted) {
    throw groupAbort.signal.reason;
  }

  return result;
}

function killHelperGroup(child, sig) {
  if (!child.pid) {
    return;
  }

  if (process.platform !== 'win32') {
    try {
      process.kill(-child.pid, sig);

      return;
    } catch {
      /* Fallback to direct child signal */
    }
  }

  try {
    child.kill(sig);
  } catch {
    /* Already exited */
  }
}

function acquirePgAdvisoryLock(env, pg, resourceKeys, timeoutMs = 180_000, externalSignal = null) {
  if (externalSignal?.aborted) {
    return Promise.reject(externalSignal.reason);
  }

  const label = resourceKeys.join(',');
  const conn = `postgresql://${pg.superUser}@${pg.host}:${pg.port}/postgres${pg.urlQuery ?? ''}`;
  const cfg = JSON.stringify({
    psqlArgs: ['-X', '-q', conn, '-v', 'ON_ERROR_STOP=1', '-At'],
    keys: resourceKeys.map(pgAdvisoryKeyPair),
    timeoutMs,
  });

  return new Promise((resolveLock, rejectLock) => {
    const child = spawn('python3', ['-c', PG_LOCK_HOLDER_PY, cfg], {
      detached: process.platform !== 'win32',
      env: sanitizePgChildEnv(env, pg),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const abortController = new AbortController();

    child.stdin.on('error', () => {});

    let stdout = '';
    let stderr = '';
    let settled = false;
    let releasing = false;
    let sawReleased = false;
    let triggerLost = () => {};
    const lost = new Promise((_, rejectLost) => {
      triggerLost = rejectLost;
    });

    lost.catch(() => {});

    const notifyLockLost = detail => {
      if (abortController.signal.aborted) {
        return;
      }

      const lossErr = new Error(`PostgreSQL advisory lock '${label}' lost unexpectedly (${detail})`);

      abortController.abort(lossErr);
      triggerLost(lossErr);
    };

    const onExternalAbort = () => {
      if (!settled) {
        settled = true;
        releasing = true;
        clearTimeout(timer);
        killHelperGroup(child, 'SIGKILL');
        rejectLock(externalSignal.reason);
      }
    };

    const clearAcquireWatchers = () => {
      clearTimeout(timer);

      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    };

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        releasing = true;
        clearAcquireWatchers();
        killHelperGroup(child, 'SIGKILL');
        rejectLock(new Error(`Timed out waiting for PostgreSQL advisory lock (${label})`));
      }
    }, timeoutMs + 5_000);

    if (externalSignal) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let lineBuf = '';
    const watchResolvers = new Map();
    const resolveAllWatchers = () => {
      for (const resolvers of watchResolvers.values()) {
        for (const fn of resolvers) {
          fn();
        }
      }

      watchResolvers.clear();
    };

    child.stdout.on('data', chunk => {
      stdout += chunk;
      lineBuf += chunk;

      while (lineBuf.includes('\n')) {
        const nl = lineBuf.indexOf('\n');
        const line = lineBuf.slice(0, nl).trim();

        lineBuf = lineBuf.slice(nl + 1);

        if (line === 'RELEASED') {
          sawReleased = true;
        } else if (line.startsWith('WATCHED ')) {
          const ackPgid = Number(line.slice(8));
          const list = watchResolvers.get(ackPgid);

          if (list) {
            watchResolvers.delete(ackPgid);

            for (const fn of list) {
              fn();
            }
          }
        }
      }

      if (!settled && stdout.includes('LOCKED\n')) {
        settled = true;
        clearAcquireWatchers();
        resolveLock({
          child,
          key: label,
          pid: child.pid,
          signal: abortController.signal,
          lost,
          isReleasedCleanly() {
            return sawReleased;
          },
          markReleasing() {
            releasing = true;
          },
          notifyPrematureExit(detail) {
            notifyLockLost(detail);
          },
          detachForExit() {
            child.unref?.();
            child.stdin?.unref?.();
            child.stdout?.unref?.();
            child.stderr?.unref?.();
          },
          watchPgid(pgid, treeId = '') {
            if (releasing || child.exitCode !== null || child.signalCode !== null) {
              return Promise.resolve();
            }

            return new Promise(resolveAck => {
              const list = watchResolvers.get(pgid) ?? [];

              list.push(resolveAck);
              watchResolvers.set(pgid, list);

              try {
                child.stdin.write(treeId ? `WATCH ${pgid} ${treeId}\n` : `WATCH ${pgid}\n`);
              } catch {
                watchResolvers.delete(pgid);
                resolveAck();
              }
            });
          },
          unwatchPgid(pgid) {
            if (!releasing && child.exitCode === null && child.signalCode === null) {
              try {
                child.stdin.write(`UNWATCH ${pgid}\n`);
              } catch {
                /* Lock helper closed */
              }
            }
          },
        });
      }
    });
    child.stderr.on('data', chunk => {
      stderr += chunk;
    });
    child.on('error', err => {
      resolveAllWatchers();

      if (!settled) {
        settled = true;
        clearAcquireWatchers();
        rejectLock(err);
      } else if (!releasing) {
        notifyLockLost(err instanceof Error ? err.message : String(err));
      }
    });
    child.on('exit', (code, sig) => {
      resolveAllWatchers();

      if (!settled) {
        settled = true;
        clearAcquireWatchers();
        const detail = stderr.trim();
        const timedOut = /statement timeout/i.test(detail);

        rejectLock(new Error(
          timedOut
            ? `Timed out waiting for PostgreSQL advisory lock (${label}): ${detail}`
            : `PostgreSQL advisory lock helper exited (${code}) for ${label}: ${detail}`,
        ));
      } else if (!releasing) {
        notifyLockLost(`exit code ${code ?? 'null'}, signal ${sig ?? 'none'}${stderr.trim() ? `: ${stderr.trim()}` : ''}`);
      }
    });
    child.on('close', (code, sig) => {
      resolveAllWatchers();

      if (settled && (!sawReleased || code !== 0 || sig !== null)) {
        notifyLockLost(`exit code ${code ?? 'null'}, signal ${sig ?? 'none'}${stderr.trim() ? `: ${stderr.trim()}` : ''}`);
      }
    });
  });
}

export async function withPgAdvisoryLocks(env, pg, resourceKeys, fn, timeoutMs = 180_000, externalSignal = null) {
  if (!resourceKeys || resourceKeys.length === 0) {
    return fn(externalSignal, 0);
  }

  const handle = await acquirePgAdvisoryLock(env, pg, resourceKeys, timeoutMs, externalSignal);
  const scopeAbort = new AbortController();
  let primaryErr = null;
  let containmentFailures = [];
  let result;

  LOCK_CLEANUPS.set(scopeAbort.signal, new Set());
  LOCK_HANDLES.set(scopeAbort.signal, new Set([handle]));

  const onHandleAbort = () => {
    if (!scopeAbort.signal.aborted) {
      scopeAbort.abort(handle.signal.reason);
    }
  };
  let rejectExternal = () => {};
  const externalLost = new Promise((_, rejectExt) => {
    rejectExternal = rejectExt;
  });

  externalLost.catch(() => {});

  const onExternalAbort = () => {
    if (!scopeAbort.signal.aborted) {
      scopeAbort.abort(externalSignal.reason);
    }

    rejectExternal(externalSignal.reason);
  };

  if (handle.signal.aborted) {
    onHandleAbort();
  } else {
    handle.signal.addEventListener('abort', onHandleAbort, { once: true });
  }

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    if (scopeAbort.signal.aborted) {
      throw scopeAbort.signal.reason;
    }

    result = await Promise.race([
      Promise.resolve().then(() => fn(scopeAbort.signal, handle.pid)),
      handle.lost,
      externalLost,
    ]);
  } catch (err) {
    primaryErr = err;
  } finally {
    containmentFailures = await drainSignalCleanups(scopeAbort.signal);

    if (containmentFailures.length === 0) {
      await releaseOsLock(handle);
    } else {
      handle.detachForExit?.();
    }

    handle.signal.removeEventListener('abort', onHandleAbort);

    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }

    LOCK_CLEANUPS.delete(scopeAbort.signal);
    LOCK_HANDLES.delete(scopeAbort.signal);
  }

  if (containmentFailures.length > 0) {
    throw formatContainmentError(containmentFailures, primaryErr);
  }

  if (primaryErr) {
    throw primaryErr;
  }

  if (handle.signal.aborted) {
    throw handle.signal.reason;
  }

  if (scopeAbort.signal.aborted) {
    throw scopeAbort.signal.reason;
  }

  return result;
}
