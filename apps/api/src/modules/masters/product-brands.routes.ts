import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { assignProductBrandSchema, saveProductBrandSchema } from '@tezaccount/shared';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { assignProductBrand, exportBrandAssignments, listProductBrands, saveProductBrand } from './product-brands.service.js';

export function createBrandRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(createRoute({
    method: 'get', path: '/api/masters/brands', tags: ['Masters'],
    responses: { 200: { description: 'Product Brands' } },
  }), async (c) => c.json(await listProductBrands(db, c.get('organizationId'), c.var)));

  router.openapi(createRoute({
    method: 'post', path: '/api/masters/brands', tags: ['Masters'],
    request: { body: { content: { 'application/json': { schema: saveProductBrandSchema } } } },
    responses: { 200: { description: 'Save a Brand and its optional commission rate' } },
  }), async (c) => {
    const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
    const { result, replayed } = await saveProductBrand(db, actor, c.req.valid('json'));

    return c.json({ ...result, replayed });
  });

  router.openapi(createRoute({
    method: 'post', path: '/api/masters/brands/assign', tags: ['Masters'],
    request: { body: { content: { 'application/json': { schema: assignProductBrandSchema } } } },
    responses: { 200: { description: 'Assign one Brand to a set of Products' } },
  }), async (c) => {
    const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
    const { result, replayed } = await assignProductBrand(db, actor, c.req.valid('json'));

    return c.json({ ...result, replayed });
  });

  router.openapi(createRoute({
    method: 'get', path: '/api/masters/brands/export', tags: ['Masters'],
    responses: { 200: { description: 'Current Product Brand assignments in Excel' } },
  }), async (c) => {
    const excel = await exportBrandAssignments(db, c.get('organizationId'), c.var);

    c.header('Content-Disposition', 'attachment; filename="product-brands.xlsx"');
    c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    c.header('Cache-Control', 'private, no-store');

    return c.body(new Uint8Array(excel));
  });

  return router;
}
