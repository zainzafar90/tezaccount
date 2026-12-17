import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createStockTransferSchema,
  createUomSchema,
  createWarehouseSchema,
  upsertProductUomSchema,
} from '@tezaccount/shared';
import { requireAnyPermission, requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { buildPdfHeaders } from '../pdf/pdf-core.helper.js';
import { parseListPageQuery, resolvePage } from '../../infra/pagination.helper.js';
import { renderShelfLabelsPdf } from './inventory-labels-pdf.service.js';
import { getStockAdjustmentDetail } from './stock-adjustment-detail.query.js';
import { listStockAdjustments } from './stock-adjustments.query.js';
import { createUom, getWarehousesAndUomsOverview, upsertProductUom } from './uom-labels.service.js';
import { createWarehouse, transferStockBetweenWarehouses } from './warehouse-transfer.service.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createWarehouseRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/inventory/adjustments/:id', requireAnyPermission(['stock_adjust_in', 'stock_adjust_out', 'products', 'warehouses'], 'view'));
  router.get('/api/inventory/labels/pdf', requirePermission('barcode_labels', 'print'));
  router.post('/api/inventory/warehouses', requireRoles('owner', 'manager'));
  router.post('/api/inventory/transfers', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/inventory/uoms', requireRoles('owner', 'manager'));
  router.post('/api/inventory/products/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/warehouses-overview', tag: 'Inventory & Warehouses',
      summary: 'Warehouses, transfers, multi-UOM packs, and barcode/QR labels',
    }),
    async (c) =>
      c.json(
        await getWarehousesAndUomsOverview(db, c.get('organizationId'), {
          actorId: c.get('actorId'),
          actorRole: c.get('actorRole'),
          hideCostAndMargin: c.get('hideCostAndMargin'),
          permissions: c.get('permissions'),
        })
      )
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/inventory/adjustments', tag: 'Inventory & Warehouses', summary: 'Recent stock adjustments register' }),
    async (c) => {
      const page = parseListPageQuery(c.req.query());
      const dir = c.req.query('direction');

      return c.json(
        await listStockAdjustments(
          db,
          c.get('organizationId'),
          {
            actorId: c.get('actorId'),
            actorRole: c.get('actorRole'),
            hideCostAndMargin: c.get('hideCostAndMargin'),
            permissions: c.get('permissions'),
          },
          { ...resolvePage(page), q: page.q, direction: dir === 'in' || dir === 'out' ? dir : undefined }
        )
      );
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/adjustments/{id}', tag: 'Inventory & Warehouses',
      summary: 'Stock adjustment line items and journal breakdown', params: idParamSchema,
    }),
    async (c) =>
      c.json(
        await getStockAdjustmentDetail(db, c.get('organizationId'), c.req.valid('param').id, {
          actorId: c.get('actorId'),
          actorRole: c.get('actorRole'),
          hideCostAndMargin: c.get('hideCostAndMargin'),
          permissions: c.get('permissions'),
        })
      )
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/labels/pdf', tag: 'Inventory & Warehouses', summary: 'Printable shelf barcode and warranty labels PDF',
      query: z.object({ barcodeTemplate: z.string().uuid().optional(), download: z.string().optional() }),
    }),
    async (c) => {
      const pdf = await renderShelfLabelsPdf(db, c.get('organizationId'), c.req.valid('query').barcodeTemplate);
      const download = c.req.query('download') === '1';

      return new Response(new Uint8Array(pdf), { status: 200, headers: buildPdfHeaders('shelf-labels', download) });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/inventory/warehouses', tag: 'Inventory & Warehouses', summary: 'Created warehouse location', status: 201,
      body: createWarehouseSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { warehouse, replayed } = await createWarehouse(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, warehouse, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/inventory/transfers', tag: 'Inventory & Warehouses',
      summary: 'Executed dual-clock lot preserving warehouse transfer', status: 201, body: createStockTransferSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { transfer, replayed } = await transferStockBetweenWarehouses(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, transfer, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/inventory/uoms', tag: 'Inventory & Warehouses', summary: 'Created unit of measure', status: 201, body: createUomSchema }),
    async (c) => {
      const body = c.req.valid('json');
      const res = await createUom(db, {
        ...body,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/inventory/products/{id}/uoms', tag: 'Inventory & Warehouses',
      summary: 'Configured secondary product UOM conversion', status: 201, params: idParamSchema, body: upsertProductUomSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const res = await upsertProductUom(db, {
        ...body,
        productId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  return router;
}
