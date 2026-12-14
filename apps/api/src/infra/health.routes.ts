import { OpenAPIHono, z } from '@hono/zod-openapi';
import { sql } from 'drizzle-orm';
import type { TezAccountDb } from '@tezaccount/db';
import { apiRoute } from './route-helpers.js';
import type { ApiEnv } from './tenant-context.js';

interface HealthRouteOptions {
  db: TezAccountDb;
  adminDb: TezAccountDb;
  releaseSha?: string;
}

const healthSchema = z.object({ ok: z.boolean(), db: z.string(), fiscalMode: z.string() });

export function createHealthRoutes(options: HealthRouteOptions) {
  const app = new OpenAPIHono<ApiEnv>();

  app.openapi(
    apiRoute({
      method: 'get',
      path: '/api/health',
      tag: 'System',
      summary: 'API health',
      responses: { 200: { description: 'API health', content: { 'application/json': { schema: healthSchema } } } },
    }),
    async (c) => {
      await Promise.all([options.adminDb.execute(sql`SELECT 1`), options.db.execute(sql`SELECT 1`)]);

      if (options.releaseSha) {
        c.header('X-TezAccount-Revision', options.releaseSha);
      }

      return c.json({ ok: true, db: 'up', fiscalMode: 'off' });
    }
  );

  return app;
}
