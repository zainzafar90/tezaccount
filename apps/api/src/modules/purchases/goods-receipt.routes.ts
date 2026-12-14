import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { createGoodsReceiptSchema, documentDraftPostingSchema, voidDocumentSchema } from '@tezaccount/shared';
import { requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { buildPdfHeaders } from '../pdf/pdf-core.helper.js';
import { goodsReceiptPdf, supplierBillReceiptPdf } from './goods-receipt-pdf.js';
import { getGoodsReceipts } from './goods-receipt.query.js';
import { createGoodsReceipt } from './goods-receipt.service.js';
import { voidGoodsReceipt } from './goods-receipt-void.service.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createGoodsReceiptRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/purchases/orders/:id/goods-receipts', requirePermission('purchase_orders', 'view'), requirePermission('grn', 'view'));
  router.get('/api/purchases/goods-receipts/:id/pdf', requirePermission('purchase_orders', 'view'), requirePermission('grn', 'view'), requirePermission('grn', 'print'));
  router.get('/api/purchases/bills/:id/goods-receipt/pdf', requirePermission('supplier_bills', 'view'), requirePermission('grn', 'view'), requirePermission('grn', 'print'));
  router.post('/api/purchases/goods-receipts', requirePermission('purchase_orders', 'view'), requirePermission('grn', 'add'));
  router.post('/api/purchases/goods-receipts/:id/void', requireRoles('owner', 'manager'), requirePermission('grn', 'void'));

  router.openapi(apiRoute({
    method: 'get', path: '/api/purchases/orders/{id}/goods-receipts', tag: 'Purchases & Payables',
    summary: 'Goods Receipt Notes and unbilled quantities for this Purchase Order', params: idParamSchema,
  }), async c => {
    const notes = await getGoodsReceipts(db, c.var, c.req.valid('param').id);

    return c.json({ notes });
  });

  router.openapi(apiRoute({
    method: 'get', path: '/api/purchases/goods-receipts/{id}/pdf', tag: 'Purchases & Payables',
    summary: 'Printable Goods Receipt Note with Stock Lots and serials', params: idParamSchema,
  }), async c => {
    const { bytes, number } = await goodsReceiptPdf(db, c.var.organizationId, c.req.valid('param').id);

    return new Response(new Uint8Array(bytes), { headers: buildPdfHeaders(number, false) });
  });

  router.openapi(apiRoute({
    method: 'get', path: '/api/purchases/bills/{id}/goods-receipt/pdf', tag: 'Purchases & Payables',
    summary: 'Goods Receipt Note for stock billed on this Supplier Bill', params: idParamSchema,
  }), async c => {
    const { bytes, number } = await supplierBillReceiptPdf(db, c.var.organizationId, c.req.valid('param').id);

    return new Response(new Uint8Array(bytes), { headers: buildPdfHeaders(number, false) });
  });

  router.openapi(apiRoute({
    method: 'post', path: '/api/purchases/goods-receipts', tag: 'Purchases & Payables',
    summary: 'Stock received and accrued against a Purchase Order', status: 201, body: createGoodsReceiptSchema.and(documentDraftPostingSchema),
  }), async c => {
    const result = await createGoodsReceipt(db, { ...c.req.valid('json'), ...writeActorOf(c) });

    return c.json({ ok: true, ...result }, 201);
  });

  router.openapi(apiRoute({
    method: 'post', path: '/api/purchases/goods-receipts/{id}/void', tag: 'Purchases & Payables', summary: 'Stock and accrual reversed',
    params: idParamSchema, body: voidDocumentSchema,
  }), async c => {
    const result = await voidGoodsReceipt(db, {
      ...c.req.valid('json'), receiptId: c.req.valid('param').id, ...writeActorOf(c),
    });

    return c.json({ ok: true, ...result });
  });

  return router;
}
