import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { URL } from 'node:url';
import {
  CHECKS,
  checkCircularImports,
  checkClientIdempotency,
  checkDeadFiles,
  checkDraftFirstJournals,
  checkGetRouteRbac,
  checkJournalPostingIdempotency,
  checkPartyLocks,
  checkRlsParity,
  checkSqlRawSafety,
  checkStatechartCoverage,
  checkTenantTransactions,
  checkWriteRouteRbac,
  checkZodPatchDefaults,
  runAll,
} from './check-invariants.mjs';
import { checkRepoStandards, countLines, hasSlashLineComment, scanTsTokens, sourceHygiene } from './check-standards.mjs';

const roots = [];
const { z } = createRequire(new URL('../packages/shared/package.json', import.meta.url))('zod');

after(() => {
  roots.forEach(root => rmSync(root, { recursive: true, force: true }));
});

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'invariants-'));

  roots.push(root);

  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }

  return root;
}

function redGreen(check, red, green) {
  assert.notDeepEqual(check(fixture(red)), [], 'RED fixture must report a violation');
  assert.deepEqual(check(fixture(green)), [], 'GREEN fixture must pass');
}

const SQL = 'packages/db/src/sql/rls-and-invariants.sql';
const rlsSql = tables => `DO $$
DECLARE
  tenant_tables TEXT[] := ARRAY[${tables.map(t => `'${t}'`).join(', ')}];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;
`;
const schema = `export const widgets = pgTable('widgets', {
  id: uuid('id').primaryKey(),
  organizationId: uuid('organization_id').notNull(),
});
export const sessions = pgTable('sessions', {
  activeOrganizationId: uuid('active_organization_id'),
});
`;

const MIDDLEWARE = 'apps/api/src/infra/route-permissions.middleware.ts';
const middleware = `const EXEMPT_PREFIXES = ['/api/public/'];
const EXEMPT_EXACT = new Set([
  'POST:/api/reports/run',
]);
const WRITE_ROUTE_RULES = [
  r('POST', '^/api/widgets$', ['widgets', 'add']),
  r('PATCH', '^/api/widgets/[^/]+$', ['widgets', 'modify']),
];
`;
const writeRoutes = extra => `const base = '/api/widgets';
router.openapi(createRoute({ method: 'post', path: base, responses: {} }), h);
router.openapi(createRoute({
  method: 'patch', path: base + '/{id}',
  responses: {},
}), h);
router.openapi(createRoute({ method: 'post', path: '/api/public/khata/{token}/pay', responses: {} }), h);
router.post('/api/reports/run', h);
${extra}`;

describe('check-invariants', () => {
  test('RLS parity flags tenant table missing FORCE RLS', () => {
    redGreen(
      checkRlsParity,
      { [SQL]: rlsSql(['other']), 'packages/db/src/schema/widget.schema.ts': schema },
      { [SQL]: rlsSql(['widgets']), 'packages/db/src/schema/widget.schema.ts': schema },
    );
  });

  test('RLS parity accepts explicit ALTER TABLE FORCE', () => {
    const root = fixture({
      [SQL]: 'ALTER TABLE widgets FORCE ROW LEVEL SECURITY;\n',
      'packages/db/src/schema/widget.schema.ts': schema,
    });

    assert.deepEqual(checkRlsParity(root), []);
  });

  test('RLS parity ignores commented-out FORCE statements', () => {
    const files = sql => ({ [SQL]: sql, 'packages/db/src/schema/widget.schema.ts': schema });

    redGreen(checkRlsParity, files('-- ALTER TABLE widgets FORCE ROW LEVEL SECURITY;\n'), files('ALTER TABLE widgets FORCE ROW LEVEL SECURITY;\n'));
    assert.notDeepEqual(checkRlsParity(fixture(files('/* ALTER TABLE widgets FORCE ROW LEVEL SECURITY; */\n'))), []);
    assert.notDeepEqual(checkRlsParity(fixture(files(rlsSql(['widgets']).replace("EXECUTE format", "-- EXECUTE format")))), []);
  });

  test('write route RBAC reads double-quoted method and path', () => {
    const route = 'apps/api/src/modules/widgets/widgets.routes.ts';
    const red = 'router.openapi(createRoute({ method: "delete", path: "/api/widgets/{id}" }), h);';

    redGreen(
      checkWriteRouteRbac,
      { [MIDDLEWARE]: middleware, [route]: red },
      { [MIDDLEWARE]: middleware.replace("r('PATCH'", 'r("DELETE", "^/api/widgets/[^/]+$", []),\n  r(\'PATCH\''), [route]: red },
    );
  });

  test('write route RBAC flags uncovered write route', () => {
    const route = 'apps/api/src/modules/widgets/widgets.routes.ts';

    redGreen(
      checkWriteRouteRbac,
      { [MIDDLEWARE]: middleware, [route]: writeRoutes("router.openapi(createRoute({ method: 'delete', path: '/api/widgets/{id}' }), h);") },
      { [MIDDLEWARE]: middleware, [route]: writeRoutes('') },
    );
  });

  test('write route RBAC flags unresolvable path expression', () => {
    const root = fixture({
      [MIDDLEWARE]: middleware,
      'apps/api/src/modules/widgets/widgets.routes.ts': "router.openapi(createRoute({ method: 'post', path: missing, responses: {} }), h);",
    });

    assert.match(checkWriteRouteRbac(root)[0], /unresolvable/);
  });

  test('GET route RBAC enforces per-route coverage and ignores unrelated write guards', () => {
    const rel = 'apps/api/src/modules/widgets/widgets.routes.ts';
    const unguarded = "router.openapi(createRoute({ method: 'get', path: '/api/widgets' }), c => c.json(list(db)));";
    const postOnly = `router.post('/api/widgets', requireRoles('owner'));\n${unguarded}`;
    const otherGet = `router.get('/api/other', requirePermission('widgets', 'view'));\n${unguarded}`;
    const multilineFollowedByPost = `router.openapi(\n  createRoute({ method: 'get', path: '/api/widgets' }),\n  c => c.json(list(db, c.var.organizationId))\n);\nrouter.openapi(\n  createRoute({ method: 'post', path: '/api/widgets' }),\n  c => c.json(create(db, actorOf(c)))\n);`;
    const routeMiddleware = "router.openapi(createRoute({ method: 'get', path: '/api/widgets', middleware: [requirePermission('widgets', 'view')] }), c => c.json(list(db)));";

    redGreen(
      checkGetRouteRbac,
      { [rel]: unguarded },
      { [rel]: `router.get('/api/widgets', requirePermission('widgets', 'view'));\n${unguarded}` },
    );
    assert.notDeepEqual(checkGetRouteRbac(fixture({ [rel]: postOnly })), []);
    assert.notDeepEqual(checkGetRouteRbac(fixture({ [rel]: otherGet })), []);
    assert.notDeepEqual(checkGetRouteRbac(fixture({ [rel]: multilineFollowedByPost })), []);
    assert.notDeepEqual(checkGetRouteRbac(fixture({ [rel]: unguarded.replace('list(db)', 'list(db, c.var.organizationId)') })), []);
    assert.deepEqual(checkGetRouteRbac(fixture({ [rel]: routeMiddleware })), []);
    assert.deepEqual(checkGetRouteRbac(fixture({ [rel]: unguarded.replace('list(db)', 'list(db, c.var)') })), []);
    assert.deepEqual(checkGetRouteRbac(fixture({ [rel]: unguarded }), new Set(['/api/widgets'])), []);
  });

  test('write route RBAC reads apiRoute helper calls', () => {
    const route = 'apps/api/src/modules/widgets/widgets.routes.ts';
    const red = "router.openapi(apiRoute({ method: 'post', path: '/api/unmapped', tag: 'W', summary: 's' }), h);";
    const fixed = middleware.replace("r('PATCH'", () => "r('POST', '^/api/unmapped$', ['widgets', 'add']),\n  r('PATCH'");

    redGreen(checkWriteRouteRbac, { [MIDDLEWARE]: middleware, [route]: red }, { [MIDDLEWARE]: fixed, [route]: red });
    assert.notDeepEqual(checkWriteRouteRbac(fixture({ [MIDDLEWARE]: middleware, [route]: red.replaceAll("'", '"') })), []);
    assert.notDeepEqual(checkWriteRouteRbac(fixture({ [MIDDLEWARE]: middleware, [route]: red.replace("'/api/unmapped'", "'/api/unmapped' as const") })), []);
    assert.match(checkWriteRouteRbac(fixture({ [MIDDLEWARE]: middleware, [route]: red.replace("'/api/unmapped'", 'missing') }))[0], /unresolvable/);
  });

  test('GET route RBAC flags unguarded apiRoute GET', () => {
    const rel = 'apps/api/src/modules/widgets/widgets.routes.ts';
    const unguarded = "router.openapi(apiRoute({ method: 'get', path: '/api/unguarded', tag: 'W', summary: 's' }), c => c.json(list(db)));";

    redGreen(
      checkGetRouteRbac,
      { [rel]: unguarded },
      { [rel]: `router.get('/api/unguarded', requirePermission('widgets', 'view'));\n${unguarded}` },
    );
    assert.notDeepEqual(checkGetRouteRbac(fixture({ [rel]: unguarded.replaceAll("'", '"') })), []);
  });

  test('tenant transactions flags raw .transaction()', () => {
    const rel = 'apps/api/src/modules/widgets/widgets.service.ts';

    redGreen(
      checkTenantTransactions,
      { [rel]: 'await db.transaction(async tx => tx);' },
      { [rel]: 'await withTenantTx(db, orgId, async tx => tx);' },
    );
    assert.deepEqual(checkTenantTransactions(fixture({ [rel]: 'await adminDb.transaction(async tx => tx);' }), new Set([rel])), []);
    assert.notDeepEqual(checkTenantTransactions(fixture({ [rel]: 'await db.transaction (async tx => tx);' })), []);
    assert.notDeepEqual(checkTenantTransactions(fixture({ 'apps/api/src/infra/widgets.ts': 'await db.transaction(async tx => tx);' })), []);
  });

  test('Zod PATCH guard flags .partial() + .default() trap', () => {
    const base = z.object({ name: z.string(), active: z.boolean().default(true) });

    assert.match(checkZodPatchDefaults('', { updateWidgetSchema: base.partial() })[0], /updateWidgetSchema.*active/);
    assert.deepEqual(checkZodPatchDefaults('', {
      updateWidgetSchema: z.object({ name: z.string(), active: z.boolean() }).partial(),
      patchStrictSchema: z.object({ id: z.string() }),
      createWidgetSchema: base,
    }), []);
  });

  test('Zod PATCH guard walks the schema when a required field hides defaults', () => {
    const red = z.object({ version: z.number(), active: z.boolean().default(true) });
    const nested = z.object({ version: z.number(), meta: z.object({ tag: z.string().default('x') }).optional() });
    const inArray = z.object({ version: z.number(), rows: z.array(z.object({ active: z.boolean().default(true) })) });

    assert.match(checkZodPatchDefaults('', { patchWidgetSchema: red })[0], /patchWidgetSchema.*active/);
    assert.match(checkZodPatchDefaults('', { updateWidgetSchema: nested })[0], /meta\.tag/);
    assert.match(checkZodPatchDefaults('', { updateWidgetSchema: inArray })[0], /rows\.active/);
    assert.deepEqual(checkZodPatchDefaults('', { patchWidgetSchema: z.object({ version: z.number(), active: z.boolean().optional() }) }), []);
  });

  test('client idempotency flags crypto.randomUUID() in .api/.queries and direct headers', () => {
    const api = 'apps/web/src/features/widgets/widgets.api.ts';
    const q = 'apps/web/src/features/widgets/widgets.queries.ts';
    const ui = 'apps/web/src/features/widgets/widget-drawer.tsx';

    redGreen(checkClientIdempotency, { [api]: "headers: { 'Idempotency-Key': crypto.randomUUID() }" }, { [api]: "headers: { 'Idempotency-Key': idempotencyKey }" });
    redGreen(checkClientIdempotency, { [q]: 'const id = crypto.randomUUID();' }, { [q]: "headers: idempotencyHeaders(idempotencyKey)" });

    for (const bad of [
      "headers: { 'Idempotency-Key': crypto.randomUUID() }",
      "headers: { [`Idempotency-Key`]: crypto.randomUUID() }",
      "headers['Idempotency-Key'] = crypto.randomUUID();",
      "headers.set('Idempotency-Key', crypto.randomUUID());",
      "new Headers([['Idempotency-Key', crypto.randomUUID()]]);",
      "headers: idempotencyHeaders(crypto.randomUUID())",
      "mutate({ idempotencyKey: crypto.randomUUID() });",
    ]) {
      assert.notDeepEqual(checkClientIdempotency(fixture({ [ui]: bad })), [], `must flag: ${bad}`);
    }

    assert.deepEqual(checkClientIdempotency(fixture({ [ui]: "headers: { 'Idempotency-Key': (retry.current ??= crypto.randomUUID()) }" })), []);
  });

  test('journal posting idempotency flags service without runIdempotentTx', () => {
    const rel = 'apps/api/src/modules/widgets/widgets.service.ts';
    const post = "import { postJournalInTx } from '../ledger/journal-writer.js';\nawait postJournalInTx(tx, input);";

    redGreen(
      checkJournalPostingIdempotency,
      { [rel]: `await withTenantTx(db, org, async tx => {\n${post}\n});` },
      { [rel]: `await runIdempotentTx(db, opts, async tx => {\n${post}\n});` },
    );
  });

  test('party locks flags raw FOR UPDATE on customers', () => {
    const rel = 'apps/api/src/modules/widgets/widgets.service.ts';

    redGreen(
      checkPartyLocks,
      { [rel]: 'await tx.execute(sql`SELECT id FROM customers WHERE id = ${id} FOR UPDATE`);' },
      { [rel]: 'await tx.execute(sql`SELECT id FROM customers WHERE id = ${id} FOR NO KEY UPDATE`);' },
    );
    redGreen(
      checkPartyLocks,
      { [rel]: "await tx.select().from(suppliers).where(eq(suppliers.id, id)).for('update');" },
      { [rel]: "await tx.select().from(suppliers).where(eq(suppliers.id, id)).for('no key update');" },
    );
    redGreen(
      checkPartyLocks,
      { [rel]: 'await tx.select().from(customers).where(eq(customers.id, id)).for("update");' },
      { [rel]: 'await tx.select().from(customers).where(eq(customers.id, id)).for("no key update");' },
    );
    assert.notDeepEqual(checkPartyLocks(fixture({ [rel]: "await tx.select().from(customers).for('update', { skipLocked: true });" })), []);
    assert.notDeepEqual(checkPartyLocks(fixture({ [rel]: `await tx.select().from(customers)${'\n  .where(x)'.repeat(60)}.for('update');` })), []);
  });

  test('sql.raw safety flags dynamic argument', () => {
    const rel = 'packages/db/src/widgets.ts';

    redGreen(checkSqlRawSafety, { [rel]: 'sql.raw(tableName);' }, { [rel]: "sql.raw('customers');" });
    assert.notDeepEqual(checkSqlRawSafety(fixture({ [rel]: 'sql.raw(`select ${x}`);' })), []);
  });

  test('circular imports flags A -> B -> A', () => {
    const a = 'apps/api/src/a.ts';
    const b = 'apps/api/src/b.ts';
    const red = checkCircularImports(fixture({ [a]: "import { b } from './b.js';", [b]: "import { a } from './a.js';" }));

    assert.deepEqual(red, [`Circular import: ${a} -> ${b} -> ${a}`]);
    assert.deepEqual(checkCircularImports(fixture({ [a]: "import { b } from './b.js';", [b]: 'export const b = 1;' })), []);
  });

  test('dead files flags unimported source file', () => {
    const files = {
      'apps/api/src/index.ts': "import { used } from './used.js';",
      'apps/api/src/used.ts': 'export const used = 1;',
    };

    redGreen(checkDeadFiles, { ...files, 'apps/api/src/orphan.ts': 'export const orphan = 1;' }, files);
    redGreen(
      checkDeadFiles,
      { ...files, 'apps/api/src/orphan.ts': 'export const orphan = 1;', 'apps/api/src/orphan.test.ts': "import { orphan } from './orphan.js';" },
      { ...files, 'apps/api/src/used.test.ts': "import { used } from './used.js';" },
    );
  });

  test('standards scanner separates comments, strings, and template code', () => {
    const apostrophe = scanTsTokens("/* Runs after Dialog's focus */\nconst a = parseFloat(x);\n");
    const commented = scanTsTokens('/* Avoid parseFloat() */\nconst a = toMinor(x);\n');
    const template = scanTsTokens('const a = `total ${parseFloat(x)} ${`n ${y}`}`;\n');
    const money = 'apps/api/src/modules/widgets/widgets.service.ts';

    assert.deepEqual(apostrophe.blockComments, [" Runs after Dialog's focus "]);
    assert.notDeepEqual(sourceHygiene(money, apostrophe), []);
    assert.deepEqual(sourceHygiene(money, commented), []);
    assert.match(sourceHygiene(money, template)[0], /parseFloat/);
    assert.match(sourceHygiene(money, scanTsTokens('let n = 5; const r = n++ / parseFloat(x);\n'))[0], /parseFloat/);
    assert.equal(hasSlashLineComment(scanTsTokens("const url = 'https://x'; const re = /\\/\\//;\n")), false);
    assert.equal(hasSlashLineComment(scanTsTokens("const a = 1; // narration\n")), true);
  });

  test('standards enforces 200L source / 220L test limit, CR newlines, and .mts/.cts', () => {
    const lines = (n, sep = '\n') => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join(sep);

    assert.equal(countLines(lines(201, '\r')), 201);
    assert.deepEqual(checkRepoStandards(fixture({ 'packages/shared/src/ok.ts': lines(200), 'packages/shared/src/ok.test.ts': lines(220) })), []);
    assert.match(checkRepoStandards(fixture({ 'packages/shared/src/over.ts': lines(201) }))[0], /200-line limit/);
    assert.match(checkRepoStandards(fixture({ 'packages/shared/src/over.test.ts': lines(221) }))[0], /220-line limit/);
    assert.match(checkRepoStandards(fixture({ 'packages/shared/src/cr.mts': lines(201, '\r') }))[0], /200-line limit/);
    assert.match(checkRepoStandards(fixture({ 'packages/shared/src/bad.cts': 'const a = 1; // nope\r' }))[0], /block comments/);
  });

  test('draft-first journals flags direct posted insert', () => {
    const rel = 'apps/api/src/modules/ledger/widgets.ts';

    redGreen(
      checkDraftFirstJournals,
      { [rel]: "await tx.insert(journalEntries).values({ id, status: 'posted' });" },
      { [rel]: "await tx.insert(journalEntries).values({ id, status: 'draft' });" },
    );
  });

  test('statechart coverage flags unexported or unaudited machine', () => {
    const dir = 'packages/accounting-core/src/state-machines';
    const machine = { [`${dir}/widget.machine.ts`]: 'export const widgetMachine = {};' };
    const contexts = body => `const contexts = {\n${body}\n};\n`;

    redGreen(
      checkStatechartCoverage,
      { ...machine, [`${dir}/index.ts`]: '', 'scripts/check-statecharts.mjs': contexts('') },
      { ...machine, [`${dir}/index.ts`]: "export * from './widget.machine.js';", 'scripts/check-statecharts.mjs': contexts('  widgetMachine: [{}],') },
    );
  });

  test('every check runs against the real repo without crashing', () => {
    const results = runAll();

    assert.equal(results.length, CHECKS.length);

    for (const { name, errors } of results) {
      assert.ok(!errors.some(e => e.startsWith('checker crashed')), `${name}: ${errors[0]}`);
    }
  });
});
