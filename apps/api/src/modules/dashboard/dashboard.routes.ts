import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { dashboardPeriodSchema } from '@tezaccount/shared';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { getExecutiveDashboard } from './dashboard.query.js';
import { apiRoute } from '../../infra/route-helpers.js';

const dashboardQuery = z.object({
  role: z.enum(['executive', 'sales', 'treasury', 'inventory']).default('executive'),
  period: dashboardPeriodSchema,
  branchId: z.string().uuid().optional(),
  months: z.coerce.number().int().min(3).max(24).default(12),
});

export function createDashboardRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/dashboard/overview', tag: 'Dashboard', summary: 'Live Executive & Role KPI Dashboard with aging rings and cashflow',
      query: dashboardQuery,
    }),
    async (c) => {
      const { role, period, months, branchId } = c.req.valid('query');
      const data = await getExecutiveDashboard(db, c.get('organizationId'), role, period, months, c.var, branchId);

      return c.json(data);
    }
  );

  return router;
}
