import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkE2eCoverageAndHygiene } from './check-e2e-invariants.mjs';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.turbo', 'build', 'coverage', 'test-results', 'playwright-report']);
const SOURCE_EXTS = ['.ts', '.tsx'];
const IMPORTER_EXTS = ['.ts', '.tsx', '.mts', '.mjs', '.js', '.cjs'];

const GET_MIDDLEWARE_GUARD = /\b(requirePermission|requireAnyPermission|requireRoles|require\w*Admin)\b/;
const GET_INLINE_GUARD = /\b(hasActorPermission|assertActorPermission|assertPermissionOrRole|assertPurchaseAccess|assertReportAccess|require\w*Admin|actorOf)\b|\bc\.var\b(?!\.(?!permissions\b|isOrgAdmin\b|actorRole\b))|c\.get\(\s*['"]permissions['"]\s*\)/;
const GET_RBAC_ALLOWLIST = new Set([
  '/api/banking/accounts',
  '/api/banking/cheque-books',
  '/api/governance/audit-logs',
  '/api/governance/audit-options',
  '/api/inventory/adjustments',
  '/api/inventory/price-lists',
  '/api/inventory/price-lists/options',
  '/api/inventory/price-lists/{id}/customers',
  '/api/inventory/price-lists/{id}/export.csv',
  '/api/inventory/price-lists/{id}/products',
  '/api/inventory/shelf-warranty',
  '/api/inventory/warehouses-overview',
  '/api/manufacturing/overview',
  '/api/organization/branches',
  '/api/projects-budgets/overview',
  '/api/reports/catalog',
  '/api/session',
  '/api/session/organizations',
  '/api/settings/organization',
  '/api/settings/smart',
  '/api/shell/summary',
  '/api/tax/iris/annex-h1',
  '/api/tax/iris/annex-j',
  '/api/tax/overview',
  '/api/workforce/overview',
]);
const ADMIN_TRANSACTION_ALLOWLIST = new Set([
  'apps/api/src/modules/governance/governance-members.service.ts',
  'apps/api/src/modules/platform/saas-plans.service.ts',
  'apps/api/src/modules/tenant/seed-demo-subscription.helper.ts',
]);
const JOURNAL_IDEMPOTENCY_ALLOWLIST = new Set();
const TEST_SUPPORT_FILES = new Set([
  'apps/web/src/features/pos/pos-memory-storage.ts',
  'apps/web/src/i18n/locale-catalog.ts',
]);
const WEB_RAW_QUERY_ALLOWLIST = new Set([
  'apps/web/src/app/use-tenant-query.ts',
  'apps/web/src/features/auth/auth.queries.ts',
  'apps/web/src/features/organizations/organization-switcher.tsx',
  'apps/web/src/features/pos/pos-queue-review.ts',
  'apps/web/src/features/public-khata/public-khata-page.tsx',
]);
const WRITE_EXEMPT_EXTRA = ['POST:/api/client-error', 'POST:/api/client-event'];
const DEAD_FILE_ENTRY = /^(index|main|app|vite-env\.d|i18next\.d|test-setup|vitest\.config|drizzle\.config|seed.*|push)$/;
const CIRCULAR_ROOTS = ['packages/shared/src', 'packages/accounting-core/src', 'packages/db/src', 'apps/api/src', 'apps/web/src'];

export function isTestPath(rel) {
  return /(^|\/)(__tests__|e2e)\//.test(rel) || /\.(test|spec)\.(ts|tsx|mts|mjs|js|cjs)$/.test(rel);
}

export function listFiles(root, dir, exts = SOURCE_EXTS) {
  const start = join(root, dir);
  const found = [];

  if (!existsSync(start)) {
    return found;
  }

  const visit = (full) => {
    for (const entry of readdirSync(full)) {
      if (SKIP_DIRS.has(entry) || entry.startsWith('.')) {
        continue;
      }

      const next = join(full, entry);

      if (statSync(next).isDirectory()) {
        visit(next);
      } else if (exts.some(ext => entry.endsWith(ext))) {
        found.push(relative(root, next).split('\\').join('/'));
      }
    }
  };

  visit(start);

  return found.sort();
}

function read(root, rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function sourceFiles(root, dir, filter = () => true) {
  return listFiles(root, dir).filter(rel => !isTestPath(rel) && filter(rel));
}

function lineOf(content, index) {
  return content.slice(0, index).split('\n').length;
}

function balancedBlock(content, openIndex) {
  const open = content[openIndex];
  const close = open === '{' ? '}' : open === '[' ? ']' : ')';
  let depth = 0;
  let quote = null;

  for (let i = openIndex; i < content.length; i += 1) {
    const ch = content[i];

    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }

      continue;
    }

    if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch;
    } else if (ch === open) {
      depth += 1;
    } else if (ch === close) {
      depth -= 1;

      if (depth === 0) {
        return content.slice(openIndex, i + 1);
      }
    }
  }

  return content.slice(openIndex);
}

function quotedStrings(text) {
  return [...text.matchAll(/'([^']*)'|"([^"]*)"/g)].map(m => m[1] ?? m[2]);
}

function stripTsComments(content) {
  return content.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function parseSchemaTables(content) {
  const clean = stripTsComments(content);
  const tables = [];

  for (const match of clean.matchAll(/pgTable\s*\(\s*['"]([a-z0-9_]+)['"]\s*,/g)) {
    const braceAt = clean.indexOf('{', match.index + match[0].length);
    const block = braceAt === -1 ? '' : balancedBlock(clean, braceAt);

    tables.push({
      name: match[1],
      tenant: /['"]organization_id['"]/.test(block),
      hasCreatedAt: /['"]created_at['"]/.test(block),
      hasUpdatedAt: /['"]updated_at['"]/.test(block),
      hasDeletedAt: /['"]deleted_at['"]|\bdeletedAt\b/.test(block),
      hasOnUpdate: /\.\$onUpdate(?:Fn)?\s*\(/.test(block),
    });
  }

  return tables;
}

export function stripSqlComments(sql) {
  let out = '';
  let depth = 0;

  for (let i = 0; i < sql.length; i += 1) {
    const pair = sql.slice(i, i + 2);

    if (depth > 0) {
      if (pair === '/*') {
        depth += 1;
        i += 1;
      } else if (pair === '*/') {
        depth -= 1;
        i += 1;
        out += ' ';
      }
    } else if (pair === '/*') {
      depth = 1;
      i += 1;
    } else if (pair === '--') {
      const nl = sql.indexOf('\n', i);

      i = nl === -1 ? sql.length : nl - 1;
    } else if (sql[i] === '\'') {
      let j = i + 1;

      while (j < sql.length) {
        if (sql[j] === '\'' && sql[j + 1] === '\'') {
          j += 2;
        } else if (sql[j] === '\'') {
          break;
        } else {
          j += 1;
        }
      }

      out += sql.slice(i, j + 1);
      i = j;
    } else {
      out += sql[i];
    }
  }

  return out;
}

export function parseForcedRlsTables(rawSql) {
  const sql = stripSqlComments(rawSql);
  const forced = new Set();

  for (const block of sql.matchAll(/DO \$\$[\s\S]*?END \$\$;/g)) {
    const array = block[0].match(/tenant_tables\s+TEXT\[\]\s*:=\s*ARRAY\[([\s\S]*?)\];/);

    if (array && /FORCE ROW LEVEL SECURITY/.test(block[0])) {
      quotedStrings(array[1]).forEach(name => forced.add(name));
    }
  }

  for (const match of sql.matchAll(/ALTER TABLE\s+(?:ONLY\s+)?"?([a-z0-9_]+)"?\s+FORCE ROW LEVEL SECURITY/gi)) {
    forced.add(match[1]);
  }

  return forced;
}

export function checkRlsParity(root = DEFAULT_ROOT) {
  const forced = parseForcedRlsTables(read(root, 'packages/db/src/sql/rls-and-invariants.sql'));
  const errors = [];

  for (const rel of listFiles(root, 'packages/db/src/schema')) {
    for (const table of parseSchemaTables(read(root, rel))) {
      if (table.tenant && !forced.has(table.name)) {
        errors.push(`${rel}: tenant table '${table.name}' has organization_id but no FORCE ROW LEVEL SECURITY`);
      }
    }
  }

  return errors;
}

export function parseRoutePermissions(content) {
  const rules = [...content.matchAll(/\br\(\s*(['"])([A-Z]+)\1\s*,\s*(['"])((?:(?!\3).)+)\3/g)]
    .map(m => ({ method: m[2], pattern: new RegExp(m[4]) }));
  const prefixes = content.match(/EXEMPT_PREFIXES\s*=\s*\[([^\]]*)\]/);
  const exact = content.match(/EXEMPT_EXACT\s*=\s*new Set\(\[([\s\S]*?)\]\)/);

  return {
    rules,
    exemptPrefixes: prefixes ? quotedStrings(prefixes[1]) : [],
    exemptExact: new Set([...(exact ? quotedStrings(exact[1]) : []), ...WRITE_EXEMPT_EXTRA]),
  };
}

function stringConsts(content) {
  const consts = new Map();

  for (const m of content.matchAll(/\bconst\s+(\w+)\s*=\s*(?:'([^']*)'|"([^"]*)"|`([^`]*)`)/g)) {
    consts.set(m[1], m[2] ?? m[3] ?? m[4]);
  }

  return consts;
}

export function resolvePathExpr(expr, consts) {
  const parts = expr.trim().replace(/\s+as\s+const$/, '').split('+').map(p => p.trim());
  let out = '';

  for (const part of parts) {
    const literal = part.match(/^(?:'([^']*)'|"([^"]*)"|`([^`]*)`)$/);

    if (literal) {
      out += (literal[1] ?? literal[2] ?? literal[3]);
    } else if (consts.has(part)) {
      out += consts.get(part);
    } else {
      return null;
    }
  }

  return out.replace(/\$\{\s*(\w+)\s*\}/g, (_, name) => consts.get(name) ?? 'x');
}

function concretePath(path) {
  return path.replace(/\{[^}]+\}/g, 'x').replace(/:[A-Za-z_]\w*/g, 'x');
}

const PATH_TOKEN = String.raw`(?:'[^']*'|"[^"]*"|\`[^\`]*\`|\w+)`;
const PATH_PROPERTY = new RegExp(String.raw`[{,\s]path\s*(?::\s*(${PATH_TOKEN}(?:\s*\+\s*${PATH_TOKEN})*(?:\s+as\s+\w+)?))?\s*[,\n}]`);

export function extractWriteRoutes(content) {
  const consts = stringConsts(content);
  const routes = [];
  const add = (method, expr, index) => {
    const path = resolvePathExpr(expr, consts);

    routes.push({ method: method.toUpperCase(), path, expr, line: lineOf(content, index) });
  };

  for (const m of content.matchAll(/\b(?:createRoute|apiRoute)\(\s*\{/g)) {
    const block = balancedBlock(content, m.index + m[0].length - 1);
    const method = block.match(/\bmethod:\s*['"](\w+)['"]/);

    if (method && /^(post|put|patch|delete)$/.test(method[1])) {
      const path = block.match(PATH_PROPERTY);

      add(method[1], path ? (path[1]?.trim() || 'path') : '<missing path>', m.index);
    }
  }

  for (const m of content.matchAll(/\.(post|put|patch|delete)\(\s*('[^']*'|"[^"]*"|\w+)\s*,/g)) {
    if (!m[2].includes('*')) {
      add(m[1], m[2], m.index);
    }
  }

  return routes;
}

export function isWriteCovered(perms, method, path) {
  if (perms.exemptExact.has(`${method}:${path}`) || perms.exemptPrefixes.some(p => path.startsWith(p))) {
    return true;
  }

  return perms.rules.some(rule => rule.method === method && rule.pattern.test(path));
}

export function checkWriteRouteRbac(root = DEFAULT_ROOT) {
  const perms = parseRoutePermissions(read(root, 'apps/api/src/infra/route-permissions.middleware.ts'));
  const errors = [];

  for (const rel of sourceFiles(root, 'apps/api/src', f => f.endsWith('.routes.ts'))) {
    for (const route of extractWriteRoutes(read(root, rel))) {
      if (route.path === null) {
        errors.push(`${rel}:${route.line}: unresolvable ${route.method} path expression '${route.expr}'`);
      } else if (!isWriteCovered(perms, route.method, concretePath(route.path))) {
        errors.push(`${rel}:${route.line}: ${route.method} ${route.path} matches no WRITE_ROUTE_RULES entry or exemption`);
      }
    }
  }

  return errors;
}

function routePatternToRegExp(pattern) {
  const escaped = pattern
    .replace(/\{[^}]+\}|:[A-Za-z_]\w*/g, '__PARAM__')
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/__PARAM__/g, '[^/]+');

  return new RegExp(`^${escaped}$`);
}

function extractGetGuards(content, consts) {
  const patterns = [];
  const exprs = new Set();

  for (const m of content.matchAll(/\.(get|use)\s*\(/g)) {
    const call = balancedBlock(content, content.indexOf('(', m.index));

    if (!GET_MIDDLEWARE_GUARD.test(call)) {
      continue;
    }

    const inner = call.slice(1, -1).trim();

    if (m[1] === 'use' && GET_MIDDLEWARE_GUARD.test(inner.split(',')[0])) {
      patterns.push(/^.*$/);
      continue;
    }

    const firstArg = inner.split(',')[0].trim();
    const resolved = resolvePathExpr(firstArg, consts);

    exprs.add(firstArg);

    if (resolved !== null) {
      patterns.push(routePatternToRegExp(resolved));
    }
  }

  return { patterns, exprs };
}

function extractGetRoutes(content, consts) {
  const routes = [];

  for (const m of content.matchAll(/\.openapi\s*\(/g)) {
    const call = balancedBlock(content, content.indexOf('(', m.index));
    const defStart = call.search(/\b(?:createRoute|apiRoute)\(\s*\{/);

    if (defStart === -1) {
      continue;
    }

    const braceAt = call.indexOf('{', defStart);
    const block = balancedBlock(call, braceAt);
    const method = block.match(/\bmethod:\s*['"](\w+)['"]/);

    if (!method || method[1].toLowerCase() !== 'get') {
      continue;
    }

    const pathMatch = block.match(PATH_PROPERTY);
    const expr = pathMatch ? (pathMatch[1]?.trim() || 'path') : '<missing path>';

    routes.push({
      path: resolvePathExpr(expr, consts), expr,
      inlineGuarded: GET_MIDDLEWARE_GUARD.test(block) || GET_INLINE_GUARD.test(call),
      line: lineOf(content, m.index),
    });
  }

  for (const m of content.matchAll(/\.get\s*\(/g)) {
    const call = balancedBlock(content, content.indexOf('(', m.index));
    const inner = call.slice(1, -1);
    const comma = inner.indexOf(',');

    if (comma === -1) {
      continue;
    }

    const rest = inner.slice(comma + 1);
    const isMiddlewareOnly = GET_MIDDLEWARE_GUARD.test(rest) && !/=>|function\s*\(/.test(rest);

    if (isMiddlewareOnly) {
      continue;
    }

    const expr = inner.slice(0, comma).trim();

    routes.push({
      path: resolvePathExpr(expr, consts), expr,
      inlineGuarded: GET_INLINE_GUARD.test(rest) || GET_MIDDLEWARE_GUARD.test(rest),
      line: lineOf(content, m.index),
    });
  }

  return routes;
}

export function checkGetRouteRbac(root = DEFAULT_ROOT, allowlist = GET_RBAC_ALLOWLIST) {
  const errors = [];

  for (const rel of sourceFiles(root, 'apps/api/src/modules', f => f.endsWith('.routes.ts'))) {
    const content = read(root, rel);
    const consts = stringConsts(content);
    const guards = extractGetGuards(content, consts);

    for (const route of extractGetRoutes(content, consts)) {
      if (route.path?.startsWith('/api/public/') || route.inlineGuarded || guards.exprs.has(route.expr)) {
        continue;
      }

      if (route.path === null) {
        errors.push(`${rel}:${route.line}: unresolvable GET path expression '${route.expr}' without RBAC guard`);
      } else if (!guards.patterns.some(re => re.test(concretePath(route.path))) && !allowlist.has(route.path)) {
        errors.push(`${rel}:${route.line}: GET ${route.path} has no GET/use RBAC guard, actor check, or exact-path allowlist entry`);
      }
    }
  }

  return errors;
}

export function checkTenantTransactions(root = DEFAULT_ROOT, allowlist = ADMIN_TRANSACTION_ALLOWLIST) {
  const errors = [];

  const files = ['apps/api/src/modules', 'apps/api/src/infra'].flatMap(dir => sourceFiles(root, dir));

  for (const rel of files) {
    const content = read(root, rel);

    for (const m of content.matchAll(/(\w*)\.transaction\s*\(/g)) {
      if (!(allowlist.has(rel) && m[1] === 'adminDb')) {
        errors.push(`${rel}:${lineOf(content, m.index)}: raw ${m[0]} (use withTenantTx or runIdempotentTx)`);
      }
    }
  }

  return errors;
}

const ZOD_DEFAULT_KINDS = new Set(['default', 'prefault', 'ZodDefault']);
/* Full-replace update schemas, not partial PATCH */
const FULL_REPLACE_UPDATE_SCHEMAS = new Set(['updateOrgPlanSchema', 'updateQuotationSchema']);

function zodDef(schema) {
  return schema?._zod?.def ?? schema?._def ?? schema?.def ?? null;
}

function zodChildren(def) {
  const shape = typeof def.shape === 'function' ? def.shape() : def.shape;
  const named = shape && typeof shape === 'object' ? Object.entries(shape) : [];
  const inner = ['innerType', 'schema', 'in', 'out', 'left', 'right', 'element', 'type', 'valueType', 'keyType']
    .map(k => [null, def[k]]).filter(([, v]) => v);
  const items = Array.isArray(def.items) ? def.items.map(v => [null, v]) : [];
  const options = Array.isArray(def.options) ? def.options.map(v => [null, v]) : [];

  return [...named, ...inner, ...items, ...options];
}

export function findZodDefaultPaths(schema, path = [], seen = new Set()) {
  const def = zodDef(schema);

  if (!def || seen.has(def)) {
    return [];
  }

  seen.add(def);

  const kind = def.type ?? def.typeName;
  const here = ZOD_DEFAULT_KINDS.has(kind) ? [path.join('.') || '(root)'] : [];

  return [...here, ...zodChildren(def).flatMap(([key, child]) => findZodDefaultPaths(child, key ? [...path, key] : path, seen))];
}

export function findPatchDefaultLeaks(schemas) {
  const errors = [];

  for (const [name, schema] of Object.entries(schemas)) {
    if (FULL_REPLACE_UPDATE_SCHEMAS.has(name) || !/^(update|patch)[A-Z].*Schema$/.test(name) || typeof schema?.safeParse !== 'function') {
      continue;
    }

    const result = schema.safeParse({});
    const keys = result.success && result.data && typeof result.data === 'object' ? Object.keys(result.data) : [];

    if (keys.length > 0) {
      errors.push(`${name}: parsing {} injects default key(s) ${keys.join(', ')} (PATCH would reset them)`);
    } else {
      for (const path of findZodDefaultPaths(schema)) {
        errors.push(`${name}: field ${path} uses .default() (PATCH would reset it)`);
      }
    }
  }

  return errors;
}

export function loadSharedSchemas(root = DEFAULT_ROOT) {
  const api = createRequire(pathToFileURL(join(root, 'apps/api/package.json')));

  return api('tsx/cjs/api').require(join(root, 'packages/shared/src/index.ts'), pathToFileURL(join(root, 'scripts/x.mjs')).href);
}

export function checkZodPatchDefaults(root = DEFAULT_ROOT, schemas = loadSharedSchemas(root)) {
  return findPatchDefaultLeaks(schemas);
}

const DIRECT_UUID_IDEM = new RegExp(
  [
    "(?:\\[\\s*)?['\"`]Idempotency-Key['\"`](?:\\s*\\])?\\s*:\\s*\\(?\\s*crypto\\.randomUUID\\s*\\(",
    "\\[\\s*['\"`]Idempotency-Key['\"`]\\s*\\]\\s*=\\s*\\(?\\s*crypto\\.randomUUID\\s*\\(",
    "\\.set\\s*\\(\\s*['\"`]Idempotency-Key['\"`]\\s*,\\s*\\(?\\s*crypto\\.randomUUID\\s*\\(",
    "\\[\\s*['\"`]Idempotency-Key['\"`]\\s*,\\s*\\(?\\s*crypto\\.randomUUID\\s*\\(",
    "\\bidempotencyHeaders\\s*\\(\\s*\\(?\\s*crypto\\.randomUUID\\s*\\(",
    "\\bidempotencyKey\\s*:\\s*\\(?\\s*crypto\\.randomUUID\\s*\\(",
  ].join('|'),
  'gi',
);

export function checkClientIdempotency(root = DEFAULT_ROOT) {
  const errors = [];

  for (const rel of sourceFiles(root, 'apps/web/src', f => f.endsWith('.ts') || f.endsWith('.tsx'))) {
    if (rel === 'apps/web/src/app/idempotent-mutation.ts') {
      continue;
    }

    const content = read(root, rel);

    if (rel.endsWith('.api.ts') || rel.endsWith('.queries.ts')) {
      for (const m of content.matchAll(/crypto\.randomUUID\(/g)) {
        errors.push(`${rel}:${lineOf(content, m.index)}: crypto.randomUUID() in transport/query module (use useIdempotentMutation or caller key)`);
      }

      continue;
    }

    for (const m of content.matchAll(DIRECT_UUID_IDEM)) {
      errors.push(`${rel}:${lineOf(content, m.index)}: fresh crypto.randomUUID() in Idempotency-Key (must persist across retries)`);
    }
  }

  return errors;
}

export function checkJournalPostingIdempotency(root = DEFAULT_ROOT, allowlist = JOURNAL_IDEMPOTENCY_ALLOWLIST) {
  return sourceFiles(root, 'apps/api/src/modules', f => f.endsWith('.service.ts'))
    .filter(rel => !allowlist.has(rel))
    .filter(rel => {
      const content = read(root, rel);

      return /\b(postJournalInTx|postJournalEntry)\b/.test(content) && !/\brunIdempotentTx\b/.test(content);
    })
    .map(rel => `${rel}: posts journals without runIdempotentTx`);
}

export function checkPartyLocks(root = DEFAULT_ROOT) {
  const errors = [];

  for (const rel of sourceFiles(root, 'apps/api/src')) {
    const content = read(root, rel);
    const rawSql = /\bFROM\s+"?(customers|suppliers)"?\b[^;`]*?\bFOR\s+(NO\s+KEY\s+)?UPDATE\b/gi;

    for (const m of content.matchAll(rawSql)) {
      if (!m[2]) {
        errors.push(`${rel}:${lineOf(content, m.index)}: raw FOR UPDATE on ${m[1]} (use FOR NO KEY UPDATE)`);
      }
    }

    for (const m of content.matchAll(/\.for\(\s*(['"])update\1\s*[,)]/g)) {
      const before = content.slice(0, m.index);
      const start = Math.max(...[';', 'await ', 'return '].map(token => before.lastIndexOf(token)));
      const party = before.slice(start).match(/\.from\(\s*(?:\w+\.)?(customers|suppliers)\s*\)/);

      if (party) {
        errors.push(`${rel}:${lineOf(content, m.index)}: .for('update') on ${party[1]} (use 'no key update')`);
      }
    }
  }

  return errors;
}

export function checkSqlRawSafety(root = DEFAULT_ROOT) {
  const errors = [];
  const files = [...sourceFiles(root, 'apps/api/src'), ...sourceFiles(root, 'packages/db/src')];

  for (const rel of files) {
    const content = read(root, rel);

    for (const m of content.matchAll(/\bsql\.raw\(/g)) {
      const args = balancedBlock(content, m.index + m[0].length - 1).slice(1, -1).trim();

      if (!/^(?:'[^'\\]*'|"[^"\\]*")$/.test(args)) {
        errors.push(`${rel}:${lineOf(content, m.index)}: sql.raw() argument is not a static string literal`);
      }
    }
  }

  return errors;
}

export function importSpecifiers(content) {
  const patterns = [
    /\b(?:import|export)\s[^'";]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\b(?:import|require)\(\s*['"]([^'"]+)['"]\s*[,)]/g,
  ];

  return [...new Set(patterns.flatMap(re => [...content.matchAll(re)].map(m => m[1])))];
}

export function resolveRelative(root, fromRel, spec) {
  if (!spec.startsWith('.') && !spec.startsWith('/')) {
    return null;
  }

  const base = spec.startsWith('/') ? spec : join(dirname(join(root, fromRel)), spec);
  const stem = base.replace(/\.(m?js|jsx|cjs)$/, '');
  const candidates = [base, ...IMPORTER_EXTS.concat('.d.ts').map(e => stem + e), ...SOURCE_EXTS.map(e => join(base, 'index' + e))];
  const hit = candidates.find(c => existsSync(c) && statSync(c).isFile());

  return hit ? relative(root, hit).split('\\').join('/') : null;
}

function packageEntries(root) {
  const entries = new Map();

  for (const scope of ['packages', 'apps']) {
    for (const dir of existsSync(join(root, scope)) ? readdirSync(join(root, scope)) : []) {
      const pkgFile = join(root, scope, dir, 'package.json');

      if (!existsSync(pkgFile)) {
        continue;
      }

      const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
      const exportsMap = typeof pkg.exports === 'object' && pkg.exports ? pkg.exports : {};

      for (const [sub, target] of Object.entries(exportsMap)) {
        if (typeof target === 'string') {
          entries.set(join(pkg.name, sub).replace(/\/\.$/, '').replace(/\\/g, '/'), join(scope, dir, target).replace(/\\/g, '/'));
        }
      }
    }
  }

  return entries;
}

export function buildImportGraph(root, files) {
  const pkgs = packageEntries(root);
  const graph = new Map();

  for (const rel of files) {
    const targets = new Set();

    for (const spec of importSpecifiers(read(root, rel))) {
      const target = resolveRelative(root, rel, spec) ?? (pkgs.has(spec) ? pkgs.get(spec) : null);

      if (target) {
        targets.add(target);
      }
    }

    graph.set(rel, targets);
  }

  return graph;
}

export function findCycles(graph) {
  const state = new Map();
  const stack = [];
  const seen = new Set();
  const cycles = [];

  const visit = (node) => {
    state.set(node, 1);
    stack.push(node);

    for (const next of graph.get(node) ?? []) {
      if (!graph.has(next)) {
        continue;
      }

      if (state.get(next) === 1) {
        const cycle = stack.slice(stack.indexOf(next));
        const key = [...cycle].sort().join('|');

        if (!seen.has(key)) {
          seen.add(key);
          cycles.push([...cycle, next]);
        }
      } else if (!state.has(next)) {
        visit(next);
      }
    }

    stack.pop();
    state.set(node, 2);
  };

  for (const node of graph.keys()) {
    if (!state.has(node)) {
      visit(node);
    }
  }

  return cycles;
}

export function checkCircularImports(root = DEFAULT_ROOT, dirs = CIRCULAR_ROOTS) {
  const files = dirs.flatMap(dir => sourceFiles(root, dir));

  return findCycles(buildImportGraph(root, files)).map(cycle => `Circular import: ${cycle.join(' -> ')}`);
}

function isEntrypoint(rel) {
  return DEAD_FILE_ENTRY.test(basename(rel).replace(/\.(ts|tsx)$/, ''));
}

export function checkDeadFiles(root = DEFAULT_ROOT) {
  const scopes = ['apps', 'packages'].flatMap(scope => (existsSync(join(root, scope)) ? readdirSync(join(root, scope)) : [])
    .map(dir => `${scope}/${dir}/src`));
  const candidates = scopes.flatMap(dir => sourceFiles(root, dir)).filter(rel => !isEntrypoint(rel) && !rel.endsWith('.d.ts') && !TEST_SUPPORT_FILES.has(rel));
  const importers = ['apps', 'packages', 'scripts', 'ops'].flatMap(dir => listFiles(root, dir, IMPORTER_EXTS))
    .filter(rel => !isTestPath(rel));
  const imported = new Set([...buildImportGraph(root, importers).values()].flatMap(targets => [...targets]));

  return candidates.filter(rel => !imported.has(rel)).map(rel => `${rel}: imported by zero files`);
}

export function checkDraftFirstJournals(root = DEFAULT_ROOT) {
  const errors = [];

  for (const rel of sourceFiles(root, 'apps/api/src')) {
    const content = read(root, rel);

    for (const m of content.matchAll(/\.insert\(\s*journalEntries\s*\)\s*\.values\(/g)) {
      const values = balancedBlock(content, m.index + m[0].length - 1);

      if (/\bstatus\s*:\s*['"]posted['"]/.test(values)) {
        errors.push(`${rel}:${lineOf(content, m.index)}: journalEntries inserted with status 'posted' (insert draft, then finalize)`);
      }
    }
  }

  return errors;
}

export function checkStatechartCoverage(root = DEFAULT_ROOT) {
  const dir = 'packages/accounting-core/src/state-machines';
  const index = read(root, `${dir}/index.ts`);
  const checker = read(root, 'scripts/check-statecharts.mjs');
  const contextsBlock = checker.match(/const contexts = \{([\s\S]*?)\n\};/)?.[1] ?? '';
  const errors = [];

  for (const rel of listFiles(root, dir).filter(f => f.endsWith('.machine.ts'))) {
    const file = basename(rel, '.ts');
    const names = [...read(root, rel).matchAll(/export const (\w+Machine)\b/g)].map(m => m[1]);

    if (!new RegExp(`from '\\./${file.replace('.', '\\.')}\\.js'`).test(index)) {
      errors.push(`${rel}: not re-exported by state-machines/index.ts`);
    }

    if (names.length === 0) {
      errors.push(`${rel}: exports no *Machine definition`);
    }

    for (const name of names.filter(n => !new RegExp(`^\\s*${n}:`, 'm').test(contextsBlock))) {
      errors.push(`${rel}: ${name} missing from scripts/check-statecharts.mjs contexts`);
    }
  }

  return errors;
}

const APPEND_ONLY_TABLES = new Set([
  'audit_logs',
  'depreciation_runs',
  'journal_lines',
  'message_credits',
  'message_outcomes',
  'message_tariffs',
  'quotation_billings',
]);
const MASTER_STATUS_TABLES = [
  'accounts', 'branches', 'business_units', 'categories', 'customers', 'employees',
  'org_member_policies', 'price_lists', 'product_brands', 'products', 'suppliers', 'tax_rates', 'warehouses',
];

export function checkSchemaTimestampAndStatus(root = DEFAULT_ROOT, masterTables = MASTER_STATUS_TABLES) {
  const sql = stripSqlComments(read(root, 'packages/db/src/sql/rls-and-invariants.sql'));
  const errors = [];
  const seenTables = new Set();

  if (!/CREATE OR REPLACE FUNCTION public\.set_updated_at\(\)[\s\S]*?GREATEST\(\s*clock_timestamp\(\)\s*,\s*COALESCE\(\s*OLD\.updated_at\b/i.test(sql)
      || !/CREATE OR REPLACE TRIGGER trg_zz_set_updated_at/.test(sql)) {
    errors.push('packages/db/src/sql/rls-and-invariants.sql: missing monotonic set_updated_at() or trg_zz_set_updated_at trigger');
  }

  for (const rel of listFiles(root, 'packages/db/src/schema')) {
    for (const table of parseSchemaTables(read(root, rel))) {
      seenTables.add(table.name);

      if (!table.hasCreatedAt) {
        errors.push(`${rel}: table '${table.name}' is missing created_at`);
      }

      if (table.hasDeletedAt) {
        errors.push(`${rel}: table '${table.name}' defines deleted_at (use archive status or reversal instead)`);
      }

      if (table.hasOnUpdate) {
        errors.push(`${rel}: table '${table.name}' uses .$onUpdate()/.\$onUpdateFn() (trg_zz_set_updated_at owns updated_at)`);
      }

      if (APPEND_ONLY_TABLES.has(table.name)) {
        if (table.hasUpdatedAt) {
          errors.push(`${rel}: append-only table '${table.name}' must not define updated_at`);
        }

        if (!new RegExp(`BEFORE\\s+(?:INSERT\\s+OR\\s+)?UPDATE\\s+OR\\s+DELETE\\s+ON\\s+(?:public\\.)?"?${table.name}"?\\b`, 'i').test(sql)) {
          errors.push(`${rel}: append-only table '${table.name}' has no BEFORE UPDATE OR DELETE guard trigger`);
        }
      } else if (!table.hasUpdatedAt) {
        errors.push(`${rel}: mutable table '${table.name}' is missing updated_at`);
      }
    }
  }

  for (const table of masterTables) {
    if (!seenTables.has(table)) {
      errors.push(`packages/db/src/schema: expected master table '${table}' not found (update MASTER_STATUS_TABLES if renamed)`);
      continue;
    }

    const allowed = table === 'org_member_policies'
      ? `'active'\\s*,\\s*'inactive'\\s*,\\s*'suspended'`
      : `'active'\\s*,\\s*'inactive'`;
    const checkRe = new RegExp(
      `ALTER TABLE\\s+(?:public\\.)?"?${table}"?\\s+ADD CONSTRAINT\\s+chk_${table}_status\\s+CHECK\\s*\\(\\s*status\\s+IN\\s*\\(\\s*${allowed}\\s*\\)\\s*\\)`,
      'i'
    );

    if (!checkRe.test(sql)) {
      errors.push(`packages/db/src/sql/rls-and-invariants.sql: master table '${table}' is missing valid chk_${table}_status CHECK constraint`);
    }
  }

  return errors;
}

export function checkWebTenantQueryScope(root = DEFAULT_ROOT) {
  const errors = [];
  const rawQueryRe = /\b(useQuery|useInfiniteQuery|useQueries|useSuspenseQuery|useSuspenseInfiniteQuery|useSuspenseQueries|usePrefetchQuery|usePrefetchInfiniteQuery)\s*[<(]/g;
  const rawClientFetchRe = /\.(fetchQuery|prefetchQuery|ensureQueryData|fetchInfiniteQuery|prefetchInfiniteQuery|ensureInfiniteQueryData|query|infiniteQuery)\s*[<(]/g;
  const rawImportRe = /import\s+(?:\*\s+as\s+\w+|\{[^}]*\b(useQuery|useInfiniteQuery|useQueries|useSuspenseQuery|useSuspenseInfiniteQuery|useSuspenseQueries|usePrefetchQuery|usePrefetchInfiniteQuery)\b[^}]*\})\s+from\s+['"]@tanstack\/react-query['"]/g;

  for (const rel of sourceFiles(root, 'apps/web/src')) {
    if (WEB_RAW_QUERY_ALLOWLIST.has(rel)) {
      continue;
    }

    const content = read(root, rel);

    for (const match of content.matchAll(rawQueryRe)) {
      errors.push(`${rel}:${lineOf(content, match.index)} calls raw ${match[1]}(); use useTenantQuery() so workspace and branch scope are included in the query key`);
    }

    for (const match of content.matchAll(rawClientFetchRe)) {
      errors.push(`${rel}:${lineOf(content, match.index)} calls .${match[1]}() directly; include scopedQueryKey() via a scoped helper or allowlist non-tenant queries`);
    }

    for (const match of content.matchAll(rawImportRe)) {
      errors.push(`${rel}:${lineOf(content, match.index)} imports raw ${match[1] ?? '*'} from @tanstack/react-query; use useTenantQuery() instead`);
    }
  }

  return errors;
}

export const CHECKS = [
  ['RLS parity', checkRlsParity],
  ['Schema timestamps & status', checkSchemaTimestampAndStatus],
  ['Write route RBAC', checkWriteRouteRbac],
  ['GET route RBAC', checkGetRouteRbac],
  ['Tenant transactions', checkTenantTransactions],
  ['Zod PATCH defaults', checkZodPatchDefaults],
  ['Client idempotency', checkClientIdempotency],
  ['Journal posting idempotency', checkJournalPostingIdempotency],
  ['Party lock order', checkPartyLocks],
  ['sql.raw safety', checkSqlRawSafety],
  ['Circular imports', checkCircularImports],
  ['Dead files', checkDeadFiles],
  ['Draft-first journals', checkDraftFirstJournals],
  ['Statechart coverage', checkStatechartCoverage],
  ['Web tenant query scope', checkWebTenantQueryScope],
  ['E2E coverage & hygiene', checkE2eCoverageAndHygiene],
];

export function runAll(root = DEFAULT_ROOT) {
  return CHECKS.map(([name, check]) => {
    try {
      return { name, errors: check(root) };
    } catch (error) {
      return { name, errors: [`checker crashed: ${error instanceof Error ? error.message : String(error)}`] };
    }
  });
}

function main() {
  const results = runAll();
  const failed = results.filter(r => r.errors.length > 0);

  for (const { name, errors } of results) {
    process.stdout.write(`${errors.length ? 'FAIL' : 'PASS'} ${name}${errors.length ? ` (${errors.length})` : ''}\n`);

    for (const error of errors) {
      process.stdout.write(`  - ${error}\n`);
    }
  }

  if (failed.length > 0) {
    process.stderr.write(`Invariant check FAILED: ${failed.length}/${results.length} check(s) reported violations.\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`Invariant check PASSED (${results.length} checks).\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
