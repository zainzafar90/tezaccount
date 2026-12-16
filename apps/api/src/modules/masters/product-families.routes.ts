import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  generateProductFamilySchema, groupProductFamilySchema, productFamilyActionSchema,
} from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';
import { apiRoute, idParamSchema } from '../../infra/route-helpers.js';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { runProductFamilyAction } from './product-families-actions.service.js';
import { listProductFamilies } from './product-families.query.js';
import { generateProductFamily, groupProductFamily } from './product-families.service.js';

export function createProductFamilyRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(
    apiRoute({ method: 'get', path: '/api/masters/product-families', tag: 'Masters', summary: 'Product Families' }),
    async (c) => {
      const rawWh = c.req.query('warehouseId')?.trim();

      if (rawWh && !z.string().uuid().safeParse(rawWh).success) {
        throw new DomainError('Invalid warehouseId filter', 400, 'INVALID_WAREHOUSE_ID');
      }

      return c.json(await listProductFamilies(db, c.get('organizationId'), c.var, rawWh || undefined));
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/product-families/generate', tag: 'Masters',
      summary: 'Generate a Product Family and its member Products',
      body: generateProductFamilySchema,
      responses: { 201: { description: 'Generated Product Family' }, 400: { description: 'Validation error' } },
    }),
    async (c) => {
      const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
      const { result, replayed } = await generateProductFamily(db, actor, c.req.valid('json'));

      return c.json({ ok: true, ...result, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/product-families/group', tag: 'Masters',
      summary: 'Group existing Products into a Product Family',
      body: groupProductFamilySchema,
      responses: { 201: { description: 'Grouped Product Family' }, 400: { description: 'Validation error' } },
    }),
    async (c) => {
      const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
      const { result, replayed } = await groupProductFamily(db, actor, c.req.valid('json'));

      return c.json({ ok: true, ...result, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/product-families/{id}/actions', tag: 'Masters',
      summary: 'Update options, members, prices, or ungroup a Product Family',
      params: idParamSchema,
      body: productFamilyActionSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
      const { result, replayed } = await runProductFamilyAction(db, actor, id, c.req.valid('json'));

      return c.json({ ...result, replayed });
    }
  );

  return router;
}
