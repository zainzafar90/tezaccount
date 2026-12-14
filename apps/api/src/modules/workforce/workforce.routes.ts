import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  accrueCommissionSchema,
  createEmployeeSchema,
  createSalesTargetSchema,
  payCommissionSchema,
} from '@tezaccount/shared';
import { requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { accrueSalesCommission, paySalesCommission } from './commission.service.js';
import { createEmployee, createSalesTarget } from './employee-target.service.js';
import { getWorkforceOverview } from './workforce.query.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createWorkforceRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/workforce/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/workforce/overview', tag: 'Workforce & Commissions', summary: 'Salespersons, targets attainment, and commission payouts' }),
    async (c) => c.json(await getWorkforceOverview(db, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/workforce/employees', tag: 'Workforce & Commissions', summary: 'Created employee / salesperson', status: 201,
      body: createEmployeeSchema,
    }),
    async (c) => {
      const res = await createEmployee(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/workforce/targets', tag: 'Workforce & Commissions', summary: 'Created sales target', status: 201,
      body: createSalesTargetSchema,
    }),
    async (c) => {
      const res = await createSalesTarget(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/workforce/commissions/accrue', tag: 'Workforce & Commissions', summary: 'Accrued sales commission (JN)',
      status: 201, body: accrueCommissionSchema,
    }),
    async (c) => {
      const res = await accrueSalesCommission(db, { ...c.req.valid('json'), ...writeActorOf(c) });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/workforce/commissions/{id}/pay', tag: 'Workforce & Commissions', summary: 'Paid accrued commission (EP)',
      params: idParamSchema, body: payCommissionSchema,
    }),
    async (c) => {
      const res = await paySalesCommission(db, { ...c.req.valid('json'), payoutId: c.req.valid('param').id, ...writeActorOf(c) });

      return c.json({ ok: true, ...res });
    }
  );

  return router;
}
