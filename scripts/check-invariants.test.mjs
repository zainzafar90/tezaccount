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
  checkSchemaTimestampAndStatus,
  checkSqlRawSafety,
  checkStatechartCoverage,
  checkTenantTransactions,
  checkWebTenantQueryScope,
  checkWriteRouteRbac,
  checkZodPatchDefaults,
  runAll,
} from './check-invariants.mjs';
import { checkE2eCoverageAndHygiene } from './check-e2e-invariants.mjs';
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

  test('schema timestamps & status enforces created_at, updated_at, no deleted_at, and master CHECKs', () => {
    const validSql = [
      'CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger AS $$ BEGIN NEW.updated_at := GREATEST(clock_timestamp(), COALESCE(OLD.updated_at, clock_timestamp())); RETURN NEW; END; $$ LANGUAGE plpgsql;',
      "EXECUTE format('CREATE OR REPLACE TRIGGER trg_zz_set_updated_at BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', tbl);",
      'CREATE TRIGGER trg_audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();',
      "ALTER TABLE customers ADD CONSTRAINT chk_customers_status CHECK (status IN ('active', 'inactive'));",
    ].join('\n');
    const goodSchema = `
export const customers = pgTable('customers', {
  id: uuid('id').primaryKey(),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});`;
    const schemaPath = 'packages/db/src/schema/sample.schema.ts';

    assert.deepEqual(checkSchemaTimestampAndStatus(fixture({ [SQL]: validSql, [schemaPath]: goodSchema }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({ [SQL]: validSql, [schemaPath]: goodSchema }), ['customers', 'renamed_table']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql.replace('GREATEST(clock_timestamp(), COALESCE(OLD.updated_at, clock_timestamp()))', 'now()'),
      [schemaPath]: goodSchema,
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql.replace('COALESCE(OLD.updated_at, clock_timestamp())', 'clock_timestamp()'),
      [schemaPath]: goodSchema,
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),", "/* updatedAt: timestamp('updated_at') */"),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("pgTable('customers'", "pgTable ('customers'").replace("  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),\n", ''),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),\n", ''),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),\n", ''),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("  status: varchar('status', { length: 20 }).notNull().default('active'),", "  deletedAt: timestamp('deleted_at'),"),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),", "updatedAt: timestamp('updated_at').$onUpdate(() => new Date()),"),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),", "updatedAt: timestamp('updated_at').$onUpdateFn(() => new Date()),"),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql,
      [schemaPath]: goodSchema.replace("export const auditLogs = pgTable('audit_logs', {\n  id: uuid('id').primaryKey(),", "export const auditLogs = pgTable('audit_logs', {\n  id: uuid('id').primaryKey(),\n  updatedAt: timestamp('updated_at'),"),
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql.replace("ALTER TABLE customers ADD CONSTRAINT chk_customers_status CHECK (status IN ('active', 'inactive'));", "ALTER TABLE customers ADD CONSTRAINT chk_customers_status CHECK (status IN ('active', 'deleted'));"),
      [schemaPath]: goodSchema,
    }), ['customers']), []);
    assert.notDeepEqual(checkSchemaTimestampAndStatus(fixture({
      [SQL]: validSql.replace("ALTER TABLE customers ADD CONSTRAINT chk_customers_status CHECK (status IN ('active', 'inactive'));", ''),
      [schemaPath]: goodSchema,
    }), ['customers']), []);
  });

  test('E2E coverage & hygiene enforces reachable tests, guards, scoped navigation, and Playwright config via TS AST', () => {
    const base = {
      'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: Boolean(process.env.CI), failOnFlakyTests: Boolean(process.env.CI), use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };",
      'apps/web/src/app/section-paths.ts': "export const SECTION_PATHS = { dashboard: '/', invoices: '/sales/invoices' };",
      'apps/web/src/app/settings-nav.ts': "export const SETTINGS_NAV_GROUPS = [{ links: [tab('business', 'hub.tabs.business'), link('dashboard', 'nav.dash')] }];",
      'e2e/uat-all-routes-surface.spec.ts': [
        "import { expect, test } from '@playwright/test';",
        "import { attachBrowserErrorGuards } from './e2e-helpers.js';",
        "import { SECTION_PATHS } from '../apps/web/src/app/section-paths.js';",
        "import { SETTINGS_NAV_GROUPS } from '../apps/web/src/app/settings-nav.js';",
        "import { smartModulesSchema } from '../packages/shared/src/price-lists-settings-schemas.js';",
        'const MODULE_KEYS = Object.keys(smartModulesSchema.shape);',
        "const SETTINGS_TABS = SETTINGS_NAV_GROUPS.flatMap((g) => g.links).filter((i) => i.section === 'settings').map((i) => i.id);",
        'const ROUTE_READY = { dashboard: async () => {}, invoices: async () => {} };',
        'const SETTINGS_TAB_READY = { business: async () => {} };',
        "test('surface', async ({ page }) => {",
        '  const g = attachBrowserErrorGuards(page);',
        '  const routeEntries = Object.entries(SECTION_PATHS);',
        "  const targets = [...routeEntries.map(([k, url]) => ({ kind: 'section', key: k, url, check: ROUTE_READY[k] })), ...SETTINGS_TABS.map((tab) => ({ kind: 'tab', key: tab, url: `/settings?settingsTab=${tab}`, check: SETTINGS_TAB_READY[tab] }))];",
        '  const visitedSections = new Set();',
        '  const visitedTabs = new Set();',
        "  for (const target of targets) { await page.goto(target.url); await target.check(page.locator('main'), page); if (target.kind === 'section') { const currentUrl = new URL(page.url()); expect(currentUrl.pathname).toBe(SECTION_PATHS[target.key]); visitedSections.add(target.key); } else { await expect(page).toHaveURL(new RegExp(`[?&]settingsTab=${target.key}`)); visitedTabs.add(target.key); } }",
        "  const expectedTabs = SETTINGS_NAV_GROUPS.flatMap((gr) => gr.links).filter((i) => i.section === 'settings').map((i) => i.id);",
        '  expect([...visitedSections].sort()).toEqual(Object.keys(SECTION_PATHS).sort());',
        '  expect([...visitedTabs].sort()).toEqual([...expectedTabs].sort());',
        '  const visitedModules = new Set();',
        '  for (const key of MODULE_KEYS) { const toggle = page.locator(`#module-switch-${key}`); await expect(toggle).toBeVisible(); visitedModules.add(key); }',
        '  expect([...visitedModules].sort()).toEqual(Object.keys(smartModulesSchema.shape).sort());',
        '  g.assertClean();',
        '});',
      ].join('\n'),
      'e2e/sales.spec.ts': [
        "import { test } from '@playwright/test';",
        "import { attachBrowserErrorGuards } from './e2e-helpers.js';",
        "const cfg = { url: '/sales/invoices' };",
        "test('sales', async ({ page }) => {",
        "  const g = attachBrowserErrorGuards(page);",
        "  const note = 'example force: true text in string';",
        "  const id = '1';",
        "  const tabUrl = `/settings?settingsTab=business&ref=${id}`;",
        "  await page.route('**/api/**', r => r.continue());",
        "  await page.goto('/');",
        "  await page.goto(cfg.url);",
        "  await page.goto(tabUrl);",
        "  g.assertClean();",
        '});',
      ].join('\n'),
      'e2e/uat-coverage.manifest.json': JSON.stringify({
        uatSpecs: ['e2e/uat-all-routes-surface.spec.ts', 'e2e/sales.spec.ts'],
        routes: { dashboard: 'e2e/sales.spec.ts', invoices: 'e2e/sales.spec.ts' },
        settingsTabs: { business: 'e2e/sales.spec.ts' },
      }),
    };
    const pw = body => `import { test } from '@playwright/test'; import { attachBrowserErrorGuards } from './e2e-helpers.js'; ${body}`;
    const passWith = overrides => {
      assert.deepEqual(checkE2eCoverageAndHygiene(fixture({ ...base, ...overrides })), []);
    };

    const failWith = (overrides, pattern) => {
      const merged = { ...base, ...overrides };

      for (const [k, v] of Object.entries(merged)) {
        if (v === null) {
          delete merged[k];
        }
      }

      const errs = checkE2eCoverageAndHygiene(fixture(merged));

      assert.ok(errs.some(e => pattern.test(e)), `Expected ${pattern} in ${JSON.stringify(errs)}`);
    };

    assert.deepEqual(checkE2eCoverageAndHygiene(fixture(base)), []);
    failWith({ 'playwright.config.ts': null }, /missing Playwright configuration/);
    failWith({ 'apps/web/src/app/settings-nav.ts': null }, /missing Settings nav source/);
    failWith({ 'apps/web/src/app/section-paths.ts': "const ORPHAN = '/orphan'; export const SECTION_PATHS = { dashboard: '/', invoices: '/sales/invoices', orphan: ORPHAN };" }, /missing interactive E2E spec for route 'orphan'/);
    failWith({ 'apps/web/src/app/settings-nav.ts': "export const SETTINGS_NAV_GROUPS = [{ links: [tab('business', 'a'), tab(`billing`, 'b')] }];" }, /missing interactive E2E spec for Settings tab 'billing'/);
    failWith({ 'apps/web/src/app/settings-nav.ts': "export const SETTINGS_NAV_GROUPS = [{ links: [tab('business', 'a'), { id: 'billing', section: 'settings' }] }];" }, /missing interactive E2E spec for Settings tab 'billing'/);
    failWith({ 'apps/web/src/app/settings-nav.ts': "const more = [tab('billing', 'hub.tabs.billing')]; export const SETTINGS_NAV_GROUPS = [{ links: [tab('business', 'a'), ...more] }];" }, /missing interactive E2E spec for Settings tab 'billing'/);
    failWith({ 'apps/web/src/app/settings-nav.ts': "const sections = { settings: 'settings' } as const; export const SETTINGS_NAV_GROUPS = [{ links: [tab('business', 'a'), { id: 'billing', section: sections.settings }] }];" }, /missing interactive E2E spec for Settings tab 'billing'/);
    failWith({ 'apps/web/src/app/settings-nav.ts': "export const SETTINGS_NAV_GROUPS = [{ links: [tab('business', 'a'), { id: 'billing', section: getSection() }] }];" }, /non-literal 'section' in link object/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': `${base['e2e/uat-all-routes-surface.spec.ts'].replace('for (const target of targets)', 'for (const target of targets.slice(0, 1))')}` }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': `${base['e2e/uat-all-routes-surface.spec.ts'].replace('Object.entries(SECTION_PATHS)', "Object.entries(SECTION_PATHS).filter(([key]) => key !== 'invoices')")}` }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': `${base['e2e/uat-all-routes-surface.spec.ts'].replace("i.section === 'settings'", "i.section === 'settings' && i.id !== 'business'")}` }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': `${base['e2e/uat-all-routes-surface.spec.ts'].replace('await page.goto(target.url);', "if (target.key === 'invoices') { continue; } await page.goto(target.url);")}` }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': `${base['e2e/uat-all-routes-surface.spec.ts'].replace('expect([...visitedTabs].sort()).toEqual([...expectedTabs].sort());', '')}` }, /without narrowing/);
    failWith({ 'e2e/sales.spec.ts': pw("function dead() { test('wrapped', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); g.assertClean(); }); }") }, /must register at least one top-level executable test/);
    failWith({ 'e2e/sales.spec.ts': pw("if (false) { test('dead branch', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); g.assertClean(); }); }") }, /must register at least one top-level executable test/);
    failWith({ 'e2e/sales.spec.ts': "function test(_name, _fn) {} test('local fake test', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" }, /must register at least one top-level executable test/);
    failWith({ 'e2e/sales.spec.ts': "import { test as realTest } from '@playwright/test'; void realTest; const test = (_n, _fn) => {}; test('shadowed local test', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" }, /must register at least one top-level executable test/);
    failWith({ 'e2e/Extra.SPEC.ts': pw("test('mixed case skipped', async ({ page }) => { test.skip(true, 'Pending'); const g = attachBrowserErrorGuards(page); await page.goto('/'); g.assertClean(); });") }, /non-canonical spec filename casing/);
    failWith({ 'e2e/Extra.SPEC.ts': pw("test('mixed case skipped', async ({ page }) => { test.skip(true, 'Pending'); const g = attachBrowserErrorGuards(page); await page.goto('/'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('uncalled closure', async ({ page }) => { const dead = () => { const g = attachBrowserErrorGuards(page); page.goto('/'); page.goto('/sales/invoices'); g.assertClean(); }; });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('after return', async ({ page }) => { return; const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); g.assertClean(); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('api assertClean does not satisfy browser guard', async ({ page }) => { attachBrowserErrorGuards(page); const api = attachApiActivityGuard(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); api.assertClean('x'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("let guard; test('first', async ({ page }) => { guard = attachBrowserErrorGuards(page); await page.goto('/'); }); test('second', async ({ page }) => { await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); guard.assertClean(); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('test info skip', async ({ page }) => { const g = attachBrowserErrorGuards(page); test.info().skip(true, 'Pending'); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': "import { test as pw } from '@playwright/test'; pw('aliased skip', async ({ page }) => { const g = attachBrowserErrorGuards(page); const { skip } = pw; skip(true, 'Pending'); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('param testInfo skip', async ({ page }, info) => { const g = attachBrowserErrorGuards(page); info.skip(true, 'Pending'); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("const run = async ({ page }, info) => { info.skip(true, 'Pending'); const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); }; test('named arrow testInfo skip', run);") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("const runStep = async (step) => { step.skip(); }; test('named arrow stepInfo skip', async ({ page }) => { const g = attachBrowserErrorGuards(page); await test.step('s', runStep); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('test fail modifier', async ({ page }) => { test.fail(); const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('const computed skip modifier', async ({ page }) => { const method = 'skip'; test[method](true, 'Pending'); const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('dynamic computed test modifier', async ({ page }) => { test[getModifier()](); const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('dynamic force boolean', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.click('x', { force: Boolean(process.env.CI) }); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids force: true/);
    passWith({ 'e2e/sales.spec.ts': pw("test('literal force false allowed', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.click('x', { force: false }); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('assertClean before goto', async ({ page }) => { const g = attachBrowserErrorGuards(page); g.assertClean(); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('goto before attach', async ({ page }) => { await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); const g = attachBrowserErrorGuards(page); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('shadowed inner block guard', async ({ page }) => { const g = { assertClean() {} }; { const g = attachBrowserErrorGuards(page); void g; } await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    passWith({ 'e2e/sales.spec.ts': "import { test } from '@playwright/test'; import { attachBrowserErrorGuards as monitor } from './e2e-helpers.js'; test('aliased guard import', async ({ page }) => { const g = monitor(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" });
    failWith({ 'e2e/sales.spec.ts': pw("test('conditional early return', async ({ page }) => { if (process.env.CI) { return; } const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('promise rejection callback', async ({ page }) => { const g = attachBrowserErrorGuards(page); await Promise.resolve().then(() => {}, () => page.goto('/sales/invoices')); await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('promise reject fulfillment ignored', async ({ page }) => { const g = attachBrowserErrorGuards(page); await Promise.reject().then(() => page.goto('/sales/invoices'), () => {}); await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('promise fulfillment callback ignored for nav credit', async ({ page }) => { const g = attachBrowserErrorGuards(page); await Promise.resolve().then(() => page.goto('/sales/invoices'), () => {}); await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('aliased rejected promise then ignored', async ({ page }) => { const g = attachBrowserErrorGuards(page); const pending = Promise.reject(new Error('offline')); await pending.then(() => page.goto('/sales/invoices'), () => {}); await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('try await Promise.reject unreachable', async ({ page }) => { const g = attachBrowserErrorGuards(page); try { await Promise.reject(new Error('offline')); await page.goto('/sales/invoices'); } catch {} await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('try swallowed goto', async ({ page }) => { const g = attachBrowserErrorGuards(page); try { await page.goto('/sales/invoices'); } catch {} await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('try swallowed assertClean', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); try { g.assertClean(); } catch {} });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('catch swallowed goto rejection', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/sales/invoices').catch(() => {}); await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    passWith({ 'e2e/sales.spec.ts': pw("test('rethrowing catch preserves credit', async ({ page }) => { const g = attachBrowserErrorGuards(page); try { await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); } catch (err) { throw err; } });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('off-origin route goto rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('http://localhost:4000/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('off-origin settings tab goto rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('http://localhost:4000/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to 'business' for Settings tab 'business'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('protocol-relative goto rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('//evil.test/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('try conditional throw swallowed', async ({ page }) => { const g = attachBrowserErrorGuards(page); try { if (process.env.CI) { throw new Error('skip'); } await page.goto('/sales/invoices'); } catch {} await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('annotation skip option', { annotation: { type: 'skip', description: 'temp' } }, async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("const details = { annotation: [{ type: 'fixme' }] }; test('const aliased annotation fixme', details, async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("const scenario = test.extend({}); scenario.skip(true, 'Pending'); scenario('extended skip', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('shorthand force true', async ({ page }) => { const g = attachBrowserErrorGuards(page); const force = true; await page.click('x', { force }); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids force: true/);
    failWith({ 'e2e/sales.spec.ts': pw("test('dynamic switch continue in loop', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); for (const url of ['/sales/invoices']) { switch (process.env.CI) { case 'true': continue; } await page.goto(url); } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('dynamic for-of early return', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); for (const key of Object.keys(process.env)) { if (key === 'CI') { return; } } await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('object property alias mutation', async ({ page }) => { const g = attachBrowserErrorGuards(page); const cfg = { url: '/sales/invoices' }; const state = { current: cfg }; state.current.url = '/'; await page.goto('/'); await page.goto(cfg.url); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('helper return alias mutation', async ({ page }) => { const g = attachBrowserErrorGuards(page); const cfg = { url: '/sales/invoices' }; const getRoute = () => cfg; getRoute().url = '/'; await page.goto('/'); await page.goto(cfg.url); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('unguarded second page navigation', async ({ page }) => { const g = attachBrowserErrorGuards(page); const other = await page.context().newPage(); await page.goto('/'); await other.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    passWith({ 'e2e/sales.spec.ts': pw("test('guarded second page navigation', async ({ page }) => { const g = attachBrowserErrorGuards(page); const other = await page.context().newPage(); const og = attachBrowserErrorGuards(other); await page.goto('/'); await other.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); og.assertClean(); g.assertClean(); });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('fake guard helper call', async ({ page }) => { const g = attachBrowserErrorGuards(page); const finish = (guard) => guard.assertClean(); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); finish({ assertClean() {} }); void g; });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    passWith({ 'e2e/sales.spec.ts': pw("test('real guard helper call', async ({ page }) => { const g = attachBrowserErrorGuards(page); const finish = (guard) => guard.assertClean(); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); finish(g); });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('duplicate settingsTab query param rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=features&settingsTab=business'); g.assertClean(); });") }, /does not navigate to 'business' for Settings tab 'business'/);
    passWith({ 'apps/web/src/app/settings-nav.ts': "const catalog = { links: [tab('business', 'hub.tabs.business')] }; export const SETTINGS_NAV_GROUPS = [{ links: catalog.links }];" });
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true, respectGitIgnore: true };" }, /forbids respectGitIgnore: true/);
    failWith({ 'playwright.config.ts': "export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true, projects: [{ name: 'ci', respectGitIgnore: true }] });" }, /project-level respectGitIgnore is forbidden/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('await page.goto(target.url);', "await page.goto('/');") }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('await page.goto(target.url);', "await page.goto(target.kind === 'section' ? target.url : '/settings');") }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('url: `/settings?settingsTab=${tab}`', "url: '/settings'") }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace("await target.check(page.locator('main'), page); ", '') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('await expect(page).toHaveURL(new RegExp(`[?&]settingsTab=${target.key}`)); ', '') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('const MODULE_KEYS = Object.keys(smartModulesSchema.shape);', 'const MODULE_KEYS = [];') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('expect([...visitedModules].sort()).toEqual(Object.keys(smartModulesSchema.shape).sort());', '') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('const visitedSections = new Set();', 'const visitedSections = new Set(); if (process.env.CI) { return; }') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('  for (const target of targets)', '  try { if (process.env.CI) { return; } for (const target of targets)').replace('  g.assertClean();', '  } finally { g.assertClean(); }') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('g.links', 'g.links.slice(1)') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('expect([...visitedTabs].sort()).toEqual([...expectedTabs].sort());', 'expect([...visitedTabs].sort()).toEqual([...SETTINGS_TABS].sort());') }, /without narrowing/);
    failWith({ 'e2e/sales.spec.ts': pw("test('property alias pop tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); const cfg = { urls: ['/', '/sales/invoices'] }; const urls = cfg.urls; urls.pop(); for (const u of cfg.urls) { await page.goto(u); } await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('for loop counter mutated in body', async ({ page }) => { const g = attachBrowserErrorGuards(page); const urls = ['/', '/sales/invoices']; for (let i = 0; i < urls.length; i++) { await page.goto(urls[i]); i++; } await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('for-of item mutation tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); const targets = [{ url: '/sales/invoices' }]; for (const t of targets) { t.url = '/'; } for (const target of targets) { await page.goto(target.url); } await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('forEach callback mutation tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); const targets = [{ url: '/sales/invoices' }]; targets.forEach((t) => { t.url = '/'; }); for (const target of targets) { await page.goto(target.url); } await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("function rewrite(list) { list[0].url = '/'; } test('helper param mutation tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); const targets = [{ url: '/sales/invoices' }]; rewrite(targets); for (const target of targets) { await page.goto(target.url); } await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    passWith({ 'e2e/sales.spec.ts': "import { test as scenario } from '@playwright/test'; import { attachBrowserErrorGuards } from './e2e-helpers.js'; scenario('aliased pw test', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" });
    passWith({ 'e2e/sales.spec.ts': pw("test('while true with break after 33', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); let i = 0; while (true) { i += 1; if (i === 33) { break; } } await page.goto('/sales/invoices'); g.assertClean(); });") });
    passWith({ 'e2e/sales.spec.ts': pw(`test('indexed for 33 items', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); const urls = [${Array.from({ length: 32 }, () => "'/'").join(', ')}, '/sales/invoices']; for (let i = 0; i < urls.length; i += 1) { await page.goto(urls[i]); } g.assertClean(); });`) });
    passWith({ 'e2e/sales.spec.ts': pw("const paths = ['/sales/invoices', '/']; for (let i = 0; i < paths.length; i++) { test(`sales ${i}`, async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto(paths[i]); await page.goto('/settings?settingsTab=business'); g.assertClean(); }); }") });
    passWith({ 'e2e/sales.spec.ts': pw(`test('large static array over 100', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); const urls = [${Array.from({ length: 105 }, () => "'/'").join(', ')}, '/sales/invoices']; for (const u of urls) { await page.goto(u); } g.assertClean(); });`) });
    failWith({ 'e2e/sales.spec.ts': pw("test('if true return', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); if (true) return; await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('loop break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); for (const p of ['/sales/invoices']) { break; await page.goto(p); } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('loop break iter 1', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); for (const p of ['/', '/sales/invoices']) { await page.goto(p); break; } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('loop static eq break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); for (const p of ['/', '/sales/invoices']) { if (p === '/') break; await page.goto(p); } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('loop static neq break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); for (const p of ['/', '/sales/invoices']) { if (p !== '/sales/invoices') break; await page.goto(p); } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('loop static switch return', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); for (const p of ['/', '/sales/invoices']) { switch (p) { case '/': return; default: await page.goto(p); } } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('switch fallthrough return', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); for (const p of ['/', '/sales/invoices']) { switch (p) { case '/': case '/other': return; default: await page.goto(p); } } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('loop return stops after', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); for (const p of ['/']) { await page.goto(p); return; } await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('while true no break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); while (true) { if (cond) return; } await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('while true dead break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); while (true) { if (false) break; if (page) return; } await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    passWith({ 'e2e/sales.spec.ts': pw("test('bounded polling loop', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); let attempts = 0; while (true) { if (await page.isVisible('main')) { break; } if (++attempts < 3) { continue; } throw new Error('timeout'); } await page.goto('/sales/invoices'); g.assertClean(); });") });
    passWith({ 'e2e/sales.spec.ts': pw("test('while finite neq', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); let attempt = 0; while (attempt !== 2) { await page.reload(); attempt += 1; } await page.goto('/sales/invoices'); g.assertClean(); });") });
    passWith({ 'e2e/sales.spec.ts': pw("test('do finite neq', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); let attempt = 0; do { await page.reload(); attempt += 1; } while (attempt !== 2); await page.goto('/sales/invoices'); g.assertClean(); });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('some exhausted false', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); if (['/'].some(u => u === '/sales/invoices')) { await page.goto('/sales/invoices'); } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('spread shift mutation tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); const urls = ['/', '/sales/invoices']; const copy = [...urls, urls.shift() ?? '/']; await page.goto(copy[0]); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('throwing helper stops execution', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); async function load() { throw new Error('Unavailable'); } try { await load(); await page.goto('/sales/invoices'); } catch {} g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('throwing helper tainted var', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); let url = '/sales/invoices'; function load() { url = '/'; throw Error(); } try { load(); } catch {} await page.goto(url); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('switch default before case side effect', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); const paths = ['/sales/invoices', '/']; switch (page.url()) { default: await page.goto(paths[0]); break; case paths.shift(): break; } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('reassigned callback tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); let visit = async () => { await page.goto('/sales/invoices'); }; if (true) { visit = async () => {}; } await test.step('visit', visit); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("const cfg = { url: '/sales/invoices' }; test('Object.assign alias tainted', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); const alias = cfg; Object.assign(alias, { url: '/' }); await page.goto(cfg.url); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('finally overwrites through break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); let url = '/sales/invoices'; for (const item of [1]) { try { break; } finally { url = '/'; } } await page.goto(url); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('finally return overrides break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); for (const x of [1]) { try { break; } finally { return; } } await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('labeled continue targets outer loop', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); outer: for (const a of [1]) { for (const b of [1]) { continue outer; } await page.goto('/sales/invoices'); } g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('destructured skip', async ({ page }) => { const g = attachBrowserErrorGuards(page); const { skip } = test; skip(true, 'Pending'); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    passWith({ 'e2e/sales.spec.ts': pw("test('aliased step callback', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); async function visit() { await page.goto('/sales/invoices'); } const alias = visit; await test.step('visit', alias); g.assertClean(); });") });
    passWith({ 'e2e/sales.spec.ts': pw("test('named test callback', runNamedSpec); async function runNamedSpec({ page }) { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); }") });
    failWith({ 'e2e/sales.spec.ts': pw("test('do while true', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); do { if (false) { break; } await page.reload(); } while (true); await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('for forever no break', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); for (;;) { if (false) break; if (cond) return; } await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('try return catch', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); try { return; } catch {} await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('empty array map', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); await Promise.all([].map(async () => { await page.goto('/sales/invoices'); })); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('array callback excluded elem', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); const paths = ['/', '/sales/invoices']; await Promise.all(paths.map(async path => { if (path === '/sales/invoices') { return; } await page.goto(path); })); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('array popped before map', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); const paths = ['/sales/invoices']; paths.pop(); await Promise.all(paths.map(async p => { await page.goto(p); })); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('unawaited foreach goto rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); ['/', '/sales/invoices'].forEach(p => { page.goto(p); }); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    passWith({ 'e2e/sales.spec.ts': pw("test('awaited Promise.all map goto', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); await Promise.all(['/', '/sales/invoices'].map(p => page.goto(p))); g.assertClean(); });") });
    passWith({ 'e2e/sales.spec.ts': pw("['/', '/sales/invoices'].forEach(url => { test(url, async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings?settingsTab=business'); await page.goto(url); g.assertClean(); }); });") });
    failWith({ 'e2e/sales.spec.ts': pw("[].forEach(url => { test(url, async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); }); });") }, /must register at least one top-level executable test/);
    failWith({ 'e2e/sales.spec.ts': pw("test('fn shadowed in then', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); const visit = async () => { await page.goto('/sales/invoices'); }; await Promise.resolve(() => {}).then(visit => visit()); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('bracket skip', async ({ page }) => { test['skip'](); const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("test('computed force', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.click('x', { ['force']: true }); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids force: true/);
    failWith({ 'e2e/sales.spec.ts': pw("test('bracket wait', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page['waitForTimeout'](500); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids arbitrary waitForTimeout/);
    failWith({ 'e2e/sales.spec.ts': pw("test.describe('empty', () => { test.beforeEach(async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/sales/invoices'); g.assertClean(); }); }); test('alive', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    passWith({ 'e2e/sales.spec.ts': pw("test('destructured and step', async ({ page }) => { const g = attachBrowserErrorGuards(page); const { status } = (await page.goto('/')) ?? {}; await test.step('invoices', async () => { await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); }); g.assertClean(); });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('negated url', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); await expect(page).not.toHaveURL('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("function ignore() {}\ntest('empty fn pageerror', async ({ page }) => { page.on('pageerror', ignore); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('a', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/settings'); g.assertClean(); });\ntest('b', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices?settingsTab=business'); await expect(page).toHaveURL(/settingsTab=business/); g.assertClean(); });") }, /does not navigate to 'business' for Settings tab 'business'/);
    failWith({ 'playwright.config.ts': "export default { testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) };" }, /testDir must be/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: !process.env.CI };" }, /forbidOnly must be enabled/);
    failWith({ 'playwright.config.ts': "const base = { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true }; export default { ...base, forbidOnly: false };" }, /forbidOnly must be enabled/);
    failWith({ 'playwright.config.ts': "export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true }, { testIgnore: '**/uat*.spec.ts', forbidOnly: false });" }, /forbidOnly must be enabled/);
    failWith({ 'playwright.config.ts': "export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true, projects: [{ name: 'ci', testIgnore: '**/uat*.spec.ts' }] }, { projects: [{ name: 'ci', use: { headless: true } }] });" }, /project-level testIgnore/);
    failWith({ 'playwright.config.ts': "export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true, projects: [{ name: 'ci' }, { name: 'ci', testMatch: '**/one.spec.ts' }] }, { projects: [{ name: 'ci', testMatch: '**/*.spec.ts' }] });" }, /project-level testMatch/);
    failWith({ 'playwright.config.ts': "export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true }, { projects: [{ name: process.env.BROWSER ?? 'ci' }] });" }, /project name must be a static string/);
    failWith({ 'playwright.config.ts': "[process.env.CI] = ['']; export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) };" }, /forbids mutating process\.env\.CI/);
    failWith({ 'playwright.config.ts': "import { resolvePgTarget } from './e2e/run-e2e-pg.mjs'; function setup(resolvePgTarget) { resolvePgTarget(process.env); } setup(e => { delete e.CI; }); export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) };" }, /forbids non-declarative statements/);
    failWith({ 'playwright.config.ts': "process.env.CI = ''; export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) });" }, /forbids mutating process\.env\.CI/);
    failWith({ 'playwright.config.ts': "const env = process.env; delete env.CI; export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) });" }, /forbids mutating or aliasing config bindings or process\.env/);
    failWith({ 'playwright.config.ts': "Object.assign(process.env, { CI: '' }); export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) });" }, /forbids mutating process\.env\.CI/);
    failWith({ 'playwright.config.ts': "import { env } from 'node:process'; delete env.CI; export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) };" }, /forbids mutating process\.env\.CI/);
    failWith({ 'playwright.config.ts': "const process = { env: { CI: '' } }; export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: Boolean(process.env.CI) };" }, /forbids mutating process\.env\.CI/);
    assert.deepEqual(checkE2eCoverageAndHygiene(fixture({ ...base, 'playwright.config.ts': "const platform = process.platform; export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: Boolean(process.env.CI), failOnFlakyTests: Boolean(process.env.CI), use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };" })), []);
    assert.deepEqual(checkE2eCoverageAndHygiene(fixture({ ...base, 'playwright.config.ts': "import { platform } from 'node:process'; const p = platform; export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: Boolean(process.env.CI), failOnFlakyTests: Boolean(process.env.CI), use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };" })), []);
    failWith({ 'playwright.config.ts': "function defineConfig(c) { return { ...c, testIgnore: '**/uat*' }; } export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true });" }, /forbids shadowing defineConfig/);
    failWith({ 'playwright.config.ts': "import { defineConfig } from './custom-pw'; export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true });" }, /defineConfig must be imported from @playwright\/test/);
    failWith({ 'playwright.config.ts': "const cfg = { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true }; cfg.testIgnore = '**/uat*.spec.ts'; export default defineConfig(cfg);" }, /forbids mutating process\.env\.CI or config bindings/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', forbidOnly: true, shard: { current: 1, total: 4 } };" }, /forbids top-level shard/);
    failWith({ 'playwright.config.ts': "export default { testDir: './other', testMatch: '**/*.spec.ts', forbidOnly: true };" }, /testDir must be/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 2, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };" }, /workers must be 1/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 1, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };" }, /retries must be 0/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };" }, /failOnFlakyTests must be enabled/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: 'http://localhost:4000' } };" }, /use\.baseURL must derive from resolved E2E_PORT/);
    failWith({ 'e2e/bad-helper.ts': "import { test } from '@playwright/test'; export function skipIt() { test.skip(true, 'Pending'); }" }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/bad-helper.ts': "export async function pause(page) { await page.waitForTimeout(50); }" }, /forbids arbitrary waitForTimeout/);
    failWith({ 'e2e/bad-helper.ts': "export async function smash(page) { await page.click('button', { force: true }); }" }, /forbids force: true/);
    failWith({ 'e2e/sales.spec.ts': "import { test } from '@playwright/test'; import { attachBrowserErrorGuards } from './fake-guard.js'; test('untrusted guard import', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': "import { expect, test } from '@playwright/test'; import { attachBrowserErrorGuards } from './e2e-helpers.js'; import { enterSettings } from './fake-nav.js'; test('untrusted settings helper import', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await enterSettings(page); await expect(page).toHaveURL(/settingsTab=business/); g.assertClean(); });" }, /does not navigate to 'business' for Settings tab 'business'/);
    failWith({ 'e2e/sales.spec.ts': "import * as pw from '@playwright/test'; import { attachBrowserErrorGuards } from './e2e-helpers.js'; pw.test('namespace skip', async ({ page }) => { pw.test.skip(true, 'Pending'); const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace("url, check: ROUTE_READY[k]", "url: '/', check: ROUTE_READY.dashboard") }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('const currentUrl = new URL(page.url()); expect(currentUrl.pathname).toBe(SECTION_PATHS[target.key]); ', '') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('await expect(page).toHaveURL(new RegExp(`[?&]settingsTab=${target.key}`));', 'if (false) { await expect(page).toHaveURL(new RegExp(`[?&]settingsTab=${target.key}`)); }') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('const toggle = page.locator(`#module-switch-${key}`); await expect(toggle).toBeVisible();', 'await expect(key).toBeTruthy();') }, /without narrowing/);
    failWith({ 'e2e/sales.spec.ts': pw("test('async forEach goto rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); ['/sales/invoices'].forEach(async (url) => { await page.goto(url); }); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('never settling promise stops flow', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); await new Promise(() => {}); await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('never settling unused resolve stops flow', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); await new Promise((_resolve) => {}); await page.goto('/sales/invoices'); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('custom step helper rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); const custom = { step(_n, _fn) {} }; await custom.step('fake', async () => { await page.goto('/sales/invoices'); }); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test.use({ baseURL: 'http://localhost:4000' }); test('spec baseURL override', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids spec-level baseURL or non-zero retries/);
    failWith({ 'e2e/sales.spec.ts': pw("test.describe.configure({ retries: 2 }); test('spec retries override', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids spec-level baseURL or non-zero retries/);
    failWith({ 'e2e/sales.spec.ts': pw("test('first guarded', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); }); test('second unguarded', async ({ page }) => { await page.goto('/sales/invoices'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('unguarded opened second page', async ({ page, context }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); const other = await context.newPage(); void other; g.assertClean(); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('mutated force prop rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); const opts = {}; opts.force = true; await page.locator('button').click(opts); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids force: true/);
    failWith({ 'e2e/sales.spec.ts': pw("test('opaque click options rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); const opts = {}; await page.locator('button').click(opts); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids force: true/);
    failWith({ 'e2e/sales.spec.ts': pw("test('bound waitForTimeout rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); const wait = page.waitForTimeout.bind(page); await wait(30); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids arbitrary waitForTimeout/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('await expect(page).toHaveURL(new RegExp(`[?&]settingsTab=${target.key}`));', 'await expect(page).not.toHaveURL(new RegExp(`[?&]settingsTab=${target.key}`));') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace("await target.check(page.locator('main'), page); if (target.kind === 'section') { const currentUrl = new URL(page.url()); expect(currentUrl.pathname).toBe(SECTION_PATHS[target.key]);", "const currentUrl = new URL(page.url()); await target.check(page.locator('main'), page); if (target.kind === 'section') { expect(currentUrl.pathname).toBe(SECTION_PATHS[target.key]);") }, /without narrowing/);
    passWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('const currentUrl = new URL(page.url()); expect(currentUrl.pathname).toBe(SECTION_PATHS[target.key]);', 'await expect(page).toHaveURL((u) => u.pathname === SECTION_PATHS[target.key]);') });
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('const currentUrl = new URL(page.url()); expect(currentUrl.pathname).toBe(SECTION_PATHS[target.key]);', 'await expect(page).toHaveURL((u) => u.pathname !== SECTION_PATHS[target.key] || true);') }, /without narrowing/);
    failWith({ 'e2e/sales.spec.ts': "import pw from '@playwright/test'; import { attachBrowserErrorGuards } from './e2e-helpers.js'; pw.skip(true, 'Pending'); pw('default import skip', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });" }, /forbids test\.only\/skip\/fixme/);
    failWith({ 'e2e/sales.spec.ts': pw("const { use } = test; use({ baseURL: 'http://localhost:4000' }); test('destructured use baseURL', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids spec-level baseURL or non-zero retries/);
    failWith({ 'e2e/sales.spec.ts': pw("const { configure } = test.describe; configure({ retries: 2 }); test('destructured configure retries', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); });") }, /forbids spec-level baseURL or non-zero retries/);
    failWith({ 'playwright.config.ts': "const e2ePort = 4000; export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${e2ePort}` } };" }, /use\.baseURL must derive from resolved E2E_PORT/);
    failWith({ 'playwright.config.ts': "const pg = { e2ePort: '4000' }; export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${pg.e2ePort}` } };" }, /use\.baseURL must derive from resolved E2E_PORT/);
    failWith({ 'playwright.config.ts': "process.env.E2E_PORT = '4000'; export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` } };" }, /process\.env\.E2E_PORT must derive from resolvePgTarget/);
    failWith({ 'e2e/sales.spec.ts': pw("test('conditional catch swallow', async ({ page }) => { const g = attachBrowserErrorGuards(page); try { await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); } catch (err) { if (process.env.CI) { return; } throw err; } });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/sales.spec.ts': pw("test('async helper assertClean catch swallow', async ({ page }) => { const g = attachBrowserErrorGuards(page); async function validate() { g.assertClean(); } await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); await validate().catch(() => undefined); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('unawaited async nav helper rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); async function nav() { await page.goto('/sales/invoices'); } await page.goto('/'); await page.goto('/settings?settingsTab=business'); nav(); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('  const routeEntries = Object.entries(SECTION_PATHS);', "  const SECTION_PATHS = { dashboard: '/' }; const routeEntries = Object.entries(SECTION_PATHS);") }, /without narrowing/);
    failWith({ 'e2e/pos-handheld-like.spec.ts': pw("const PHONE = { w: 390 }; const PHONES = [PHONE, { w: 360 }]; async function openPos(page, vp) { await page.setViewportSize(vp); await page.goto('/pos'); return page.locator('input'); } for (const vp of PHONES) { test(`phone ${vp.w}`, async ({ page }) => { const search = await openPos(page, vp); await search.fill('abc'); }); }") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/dynamic-reg.spec.ts': pw("for (const vp of getDynamicViewports()) { test(`dyn ${vp}`, async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); g.assertClean(); }); }") }, /unresolved dynamic test registration loop/);
    failWith({ 'e2e/nested-dynamic-reg.spec.ts': pw("test('ok', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); g.assertClean(); }); test.describe('suite', () => { for (const vp of getDynamicViewports()) { test(`dyn ${vp}`, async ({ page }) => { await page.goto('/'); }); } });") }, /unresolved dynamic test registration loop/);
    failWith({ 'e2e/sales.spec.ts': pw("test('discarding pageerror expr rejected', async ({ page }) => { page.on('pageerror', (e) => e.message); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('logging pageerror rejected', async ({ page }) => { page.on('pageerror', (e) => console.error(e)); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('unresolved pageerror handler rejected', async ({ page }) => { page.on('pageerror', unknownHandler); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('unasserted pageerror array rejected', async ({ page }) => { const errs = []; page.on('pageerror', (e) => errs.push(e)); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    failWith({ 'e2e/sales.spec.ts': pw("test('tautological pageerror expect rejected', async ({ page }) => { page.on('pageerror', () => { expect(true).toBe(true); }); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") }, /reachable test code must invoke attachBrowserErrorGuards/);
    passWith({ 'e2e/sales.spec.ts': pw("test('asserted pageerror array accepted', async ({ page }) => { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); expect(errs).toEqual([]); });") });
    passWith({ 'e2e/sales.spec.ts': pw("test('throwing pageerror handler accepted', async ({ page }) => { page.on('pageerror', (e) => { throw e; }); await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); });") });
    failWith({ 'e2e/sales.spec.ts': pw("test('finally return swallows try failures', async ({ page }) => { const g = attachBrowserErrorGuards(page); try { await page.goto('/'); await page.goto('/sales/invoices'); await page.goto('/settings?settingsTab=business'); g.assertClean(); } finally { return; } });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('  const g = attachBrowserErrorGuards(page);', '  try { const g = attachBrowserErrorGuards(page);').replace('  g.assertClean();', '  g.assertClean(); } finally { return; }') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('SETTINGS_NAV_GROUPS.flatMap((g) => g.links)', 'SETTINGS_NAV_GROUPS[0].links').replace('SETTINGS_NAV_GROUPS.flatMap((gr) => gr.links)', 'SETTINGS_NAV_GROUPS[0].links') }, /without narrowing/);
    failWith({ 'e2e/uat-all-routes-surface.spec.ts': base['e2e/uat-all-routes-surface.spec.ts'].replace('SETTINGS_NAV_GROUPS.flatMap((g) => g.links)', 'SETTINGS_NAV_GROUPS.at(0).links').replace('SETTINGS_NAV_GROUPS.flatMap((gr) => gr.links)', 'SETTINGS_NAV_GROUPS.at(0).links') }, /without narrowing/);
    failWith({ 'e2e/sales.spec.ts': pw("test('awaited map without Promise.all rejected', async ({ page }) => { const g = attachBrowserErrorGuards(page); await page.goto('/'); await page.goto('/settings?settingsTab=business'); await ['/sales/invoices'].map(async (u) => { await page.goto(u); }); g.assertClean(); });") }, /does not navigate to '\/sales\/invoices'/);
    failWith({ 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}`, ...(process.env.CI ? { baseURL: 'http://127.0.0.1:4000' } : {}) } };" }, /unresolvable object spread/);
    failWith({ 'playwright.config.ts': "export default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', workers: 1, retries: 0, forbidOnly: true, failOnFlakyTests: true, use: { baseURL: `http://127.0.0.1:${process.env.E2E_PORT}` }, projects: [{ name: 'ci', use: { ...(process.env.CI ? { baseURL: 'http://127.0.0.1:4000' } : {}) } }] });" }, /unresolvable object spread/);
    failWith({ 'e2e/uat-coverage.manifest.json': JSON.stringify({ uatSpecs: ['e2e/uat-all-routes-surface.spec.ts', 'e2e/sales.spec.ts'], routes: { dashboard: 'e2e/sales.spec.ts', invoices: 'e2e/sales.spec.ts', ghost: 'e2e/sales.spec.ts' }, settingsTabs: { business: 'e2e/sales.spec.ts' } }) }, /stale route entry 'ghost'/);
  });

  test('web tenant query scope flags raw query hooks, namespace imports, and direct client fetches outside allowlist', () => {
    const bad = fixture({
      'apps/web/src/features/sales/bad-hook.ts': "import { useQuery } from '@tanstack/react-query'; export const useBad = () => useQuery({ queryKey: ['sales'], queryFn: async () => [] });",
      'apps/web/src/features/sales/bad-ns.ts': "import * as RQ from '@tanstack/react-query'; export const useNs = () => RQ.useSuspenseQuery<Array<string>>({ queryKey: ['sales'], queryFn: async () => [] });",
      'apps/web/src/features/sales/bad-prefetch.ts': "import { usePrefetchQuery } from '@tanstack/react-query'; export const warm = (qc: { query: (o: unknown) => void }) => { usePrefetchQuery({ queryKey: ['sales'] }); qc.query({ queryKey: ['sales'] }); };",
    });
    const good = fixture({
      'apps/web/src/features/sales/good.ts': "import { useTenantQuery } from '../../app/use-tenant-query'; export const useGood = () => useTenantQuery({ queryKey: ['sales'], queryFn: async () => [] });",
      'apps/web/src/features/auth/auth.queries.ts': "import { useQuery } from '@tanstack/react-query'; export const useSess = () => useQuery({ queryKey: ['session'], queryFn: async () => null });",
    });

    const badErrors = checkWebTenantQueryScope(bad);

    assert.ok(badErrors.some((e) => /bad-hook\.ts.*calls raw useQuery\(\)/.test(e)));
    assert.ok(badErrors.some((e) => /bad-ns\.ts.*calls raw useSuspenseQuery\(\)/.test(e)));
    assert.ok(badErrors.some((e) => /bad-ns\.ts.*imports raw \*/.test(e)));
    assert.ok(badErrors.some((e) => /bad-prefetch\.ts.*calls raw usePrefetchQuery\(\)/.test(e)));
    assert.ok(badErrors.some((e) => /bad-prefetch\.ts.*calls \.query\(\)/.test(e)));
    assert.deepEqual(checkWebTenantQueryScope(good), []);
  });

  test('every check runs against the real repo without crashing', () => {
    const results = runAll();

    assert.equal(results.length, CHECKS.length);

    for (const { name, errors } of results) {
      assert.ok(!errors.some(e => e.startsWith('checker crashed')), `${name}: ${errors[0]}`);
    }
  });
});
