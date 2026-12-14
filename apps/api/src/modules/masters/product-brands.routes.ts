import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { assignProductBrandSchema, saveProductBrandSchema } from '@tezaccount/shared';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { assignProductBrand, exportBrandAssignments, listProductBrands, saveProductBrand } from './product-brands.service.js';
import { apiRoute } from '../../infra/route-helpers.js';

export function createBrandRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(apiRoute({ method: 'get', path: '/api/masters/brands', tag: 'Masters', summary: 'Product Brands' }), async (c) => c.json(await listProductBrands(db, c.get('organizationId'), c.var)));

  router.openapi(apiRoute({ method: 'post', path: '/api/masters/brands', tag: 'Masters', summary: 'Save a Brand and its optional commission rate', body: saveProductBrandSchema }), async (c) => {
    const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
    const { result, replayed } = await saveProductBrand(db, actor, c.req.valid('json'));

    return c.json({ ...result, replayed });
  });

  router.openapi(apiRoute({ method: 'post', path: '/api/masters/brands/assign', tag: 'Masters', summary: 'Assign one Brand to a set of Products', body: assignProductBrandSchema }), async (c) => {
    const actor = { ...c.var, idempotencyKey: c.req.header('Idempotency-Key') };
    const { result, replayed } = await assignProductBrand(db, actor, c.req.valid('json'));

    return c.json({ ...result, replayed });
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/masters/brands/export', tag: 'Masters', summary: 'Current Product Brand assignments in Excel' }), async (c) => {
    const excel = await exportBrandAssignments(db, c.get('organizationId'), c.var);

    c.header('Content-Disposition', 'attachment; filename="product-brands.xlsx"');
    c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    c.header('Cache-Control', 'private, no-store');

    return c.body(new Uint8Array(excel));
  });

  return router;
}
