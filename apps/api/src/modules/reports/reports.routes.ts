import { OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { TezAccountDb } from '@tezaccount/db';
import { exportReportSchema, runReportSchema } from '@tezaccount/shared';
import { actorOf, apiRoute } from '../../infra/route-helpers.js';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { executeReportEngine, exportReportFile, getEntitledReportCatalog } from './report-runner.service.js';

function reportActor(c: Context<ApiEnv>) {
  const { actorId, actorRole, isOrgAdmin, hideCostAndMargin, permissions } = actorOf(c);

  return {
    organizationId: c.var.organizationId, actorRole, actorIsOrgAdmin: isOrgAdmin, actorId, hideCostAndMargin, actorPermissions: permissions,
  };
}

export function createReportsRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/reports/catalog', tag: 'Reports',
      summary: 'Parameterized report catalog with live plan entitlements',
    }),
    async (c) => c.json(await getEntitledReportCatalog(db, c.var.organizationId))
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/reports/run', tag: 'Reports', summary: 'Executed parameterized SQL report engine',
      body: runReportSchema,
      responses: {
        200: { description: 'Executed parameterized SQL report engine' },
        403: { description: 'Plan upgrade required' },
      },
    }),
    async (c) => {
      const report = await executeReportEngine(db, { ...c.req.valid('json'), ...reportActor(c) });

      return c.json({ ok: true, report });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/reports/export', tag: 'Reports',
      summary: 'Strict-verified XLSX or formula-safe CSV file download', body: exportReportSchema,
    }),
    async (c) => {
      const file = await exportReportFile(db, { ...c.req.valid('json'), ...reportActor(c) });

      return new Response(new Uint8Array(file.body), {
        status: 200,
        headers: { 'Content-Type': file.contentType, 'Content-Disposition': `attachment; filename="${file.filename}"` },
      });
    }
  );

  return router;
}
