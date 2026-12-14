import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { stockAdjustmentSchema } from '@tezaccount/shared';
import { parseListPageQuery, resolvePage } from '../../infra/pagination.helper.js';
import { assertActorPermission, requireRoles, todayIsoDate, type ApiEnv } from '../../infra/tenant-context.js';
import { getProductCostInsight } from './product-cost-insight.query.js';
import { getShelfWarrantyBoard } from './shelf-warranty.query.js';
import { recordStockAdjustment } from './stock-adjustment.service.js';
import { actorOf, apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createInventoryRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/inventory/adjustments', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/products/{id}/cost-insight', tag: 'Inventory & Shelf-Warranty',
      summary: 'Latest supplier bill rate and stock-on-hand weighted average cost', params: idParamSchema,
      responses: {
        200: { description: 'Latest supplier bill rate and stock-on-hand weighted average cost' },
        403: { description: 'Cost visibility restricted for actor role' },
      },
    }),
    async (c) => {
      const insight = await getProductCostInsight(db, c.get('organizationId'), c.req.valid('param').id, actorOf(c));

      return c.json(insight);
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/shelf-warranty', tag: 'Inventory & Shelf-Warranty',
      summary: 'Active stock lots ranked by supplier shelf-warranty & physical expiry urgency',
    }),
    async (c) => {
      const page = parseListPageQuery(c.req.query());
      const board = await getShelfWarrantyBoard(db, c.get('organizationId'), todayIsoDate(), {
        actorId: c.get('actorId'),
        actorRole: c.get('actorRole'),
        hideCostAndMargin: c.get('hideCostAndMargin'),
        permissions: c.get('permissions'),
      }, { ...resolvePage(page), q: page.q });

      return c.json(board);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/inventory/adjustments', tag: 'Inventory & Shelf-Warranty', summary: 'Posted stock adjustment with FIFO cost layers',
      body: stockAdjustmentSchema,
      responses: {
        201: { description: 'Posted stock adjustment with FIFO cost layers' },
        400: { description: 'Validation error' },
        409: { description: 'Idempotency conflict' },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');

      assertActorPermission(
        c.get('permissions'),
        c.get('isOrgAdmin'),
        body.direction === 'in' ? 'stock_adjust_in' : 'stock_adjust_out',
        'add'
      );
      const res = await recordStockAdjustment(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, voucherNo: res.voucherNo, totalCost: res.totalCost, splitCount: res.splitCount, replayed: res.replayed }, 201);
    }
  );

  return router;
}
