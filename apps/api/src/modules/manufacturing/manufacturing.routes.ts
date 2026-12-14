import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  cancelLcSchema,
  createBomSchema,
  fundLcMarginSchema,
  openLcSchema,
  postLandedCostSchema,
  runAssemblyJobSchema,
  settleLcSchema,
  utilizeLcSchema,
} from '@tezaccount/shared';
import { requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { runAssemblyJob } from './assembly-job.service.js';
import { createBom } from './bom.service.js';
import { postLandedCost } from './landed-cost.service.js';
import { cancelLc, settleLc, utilizeLc } from './lc-lifecycle.service.js';
import { fundLcMargin, openLetterOfCredit } from './lc.service.js';
import { getManufacturingOverview } from './manufacturing.query.js';
import { actorOf, apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createManufacturingRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/manufacturing/boms', requireRoles('owner', 'manager'));
  router.post('/api/manufacturing/assembly-jobs', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/manufacturing/landed-costs', requireRoles('owner', 'manager'));
  router.post('/api/manufacturing/lcs', requireRoles('owner', 'manager'));
  router.post('/api/manufacturing/lcs/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/manufacturing/overview', tag: 'Manufacturing & Imports',
      summary: 'BOMs, assembly runs, landed costs, and Letters of Credit overview',
    }),
    async (c) =>
      c.json(
        await getManufacturingOverview(db, c.get('organizationId'), {
          actorId: c.get('actorId'),
          actorRole: c.get('actorRole'),
          hideCostAndMargin: c.get('hideCostAndMargin'),
          permissions: c.get('permissions'),
        })
      )
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/boms', tag: 'Manufacturing & Imports', summary: 'Created Bill of Materials', status: 201,
      body: createBomSchema,
    }),
    async (c) => {
      const res = await createBom(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/assembly-jobs', tag: 'Manufacturing & Imports', summary: 'Posted BOM assembly production job (ASM)',
      status: 201, body: runAssemblyJobSchema,
    }),
    async (c) => {
      const res = await runAssemblyJob(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actor: actorOf(c),
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/landed-costs', tag: 'Manufacturing & Imports',
      summary: 'Allocated landed cost across cost layers (LND)', status: 201, body: postLandedCostSchema,
    }),
    async (c) => {
      const res = await postLandedCost(db, { ...c.req.valid('json'), ...writeActorOf(c) });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/manufacturing/lcs', tag: 'Manufacturing & Imports', summary: 'Opened Letter of Credit (LC)', status: 201, body: openLcSchema }),
    async (c) => {
      const res = await openLetterOfCredit(db, { ...c.req.valid('json'), ...writeActorOf(c) });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/lcs/{id}/fund-margin', tag: 'Manufacturing & Imports', summary: 'Funded LC margin deposit',
      params: idParamSchema, body: fundLcMarginSchema,
    }),
    async (c) => {
      const res = await fundLcMargin(db, { ...c.req.valid('json'), lcId: c.req.valid('param').id, ...writeActorOf(c) });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/lcs/{id}/utilize', tag: 'Manufacturing & Imports',
      summary: 'Utilized LC documents against import payable', params: idParamSchema, body: utilizeLcSchema,
    }),
    async (c) => {
      const res = await utilizeLc(db, { ...c.req.valid('json'), lcId: c.req.valid('param').id, ...writeActorOf(c) });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/lcs/{id}/settle', tag: 'Manufacturing & Imports', summary: 'Settled LC at maturity with FX gain/loss',
      params: idParamSchema, body: settleLcSchema,
    }),
    async (c) => {
      const res = await settleLc(db, { ...c.req.valid('json'), lcId: c.req.valid('param').id, ...writeActorOf(c) });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/manufacturing/lcs/{id}/cancel', tag: 'Manufacturing & Imports', summary: 'Cancelled LC and refunded margin',
      params: idParamSchema, body: cancelLcSchema,
    }),
    async (c) => {
      const res = await cancelLc(db, { ...c.req.valid('json'), lcId: c.req.valid('param').id, ...writeActorOf(c) });

      return c.json({ ok: true, ...res });
    }
  );

  return router;
}
