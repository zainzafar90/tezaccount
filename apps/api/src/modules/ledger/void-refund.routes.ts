import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { refundSalesReceiptSchema, voidDocumentSchema } from '@tezaccount/shared';
import { requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { voidSupplierBill, voidSupplierPayment } from '../purchases/purchase-void.service.js';
import { refundSalesReceipt } from '../sales/sales-receipt-refund.service.js';
import { voidSalesInvoice, voidSalesReceipt } from '../sales/sales-void-refund.service.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createVoidRefundRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/sales/invoices/:id/void', requireRoles('owner', 'manager'));
  router.post('/api/sales/receipts/:id/void', requireRoles('owner', 'manager'));
  router.post('/api/sales/receipts/:id/refund', requireRoles('owner', 'manager'));
  router.post('/api/purchases/bills/:id/void', requireRoles('owner', 'manager'));
  router.post('/api/purchases/payments/:id/void', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/invoices/{id}/void', tag: 'Sales & Tranches',
      summary: 'Voided sales invoice, restored FIFO layers, posted reversing JN', params: idParamSchema, body: voidDocumentSchema,
    }),
    async (c) => {
      const data = await voidSalesInvoice(db, { ...c.req.valid('json'), ...writeActorOf(c), invoiceId: c.req.valid('param').id });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/receipts/{id}/void', tag: 'Sales & Tranches',
      summary: 'Voided customer receipt, restored invoice balances, posted reversing JN', params: idParamSchema, body: voidDocumentSchema,
    }),
    async (c) => {
      const data = await voidSalesReceipt(db, { ...c.req.valid('json'), ...writeActorOf(c), receiptId: c.req.valid('param').id });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/receipts/{id}/refund', tag: 'Sales & Tranches',
      summary: 'Posted Customer Receipt Refund (RSR) against 230201 credit balance', status: 201, params: idParamSchema,
      body: refundSalesReceiptSchema,
    }),
    async (c) => {
      const data = await refundSalesReceipt(db, { ...c.req.valid('json'), ...writeActorOf(c), receiptId: c.req.valid('param').id });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/purchases/bills/{id}/void', tag: 'Purchases & Payables',
      summary: 'Voided supplier bill, cleared unconsumed lots, posted reversing JN', params: idParamSchema, body: voidDocumentSchema,
    }),
    async (c) => {
      const perms = c.get('permissions');
      const canDeleteLinkedAssets = Boolean(c.get('isOrgAdmin')) || perms === undefined || Boolean(perms.asset_register?.includes('delete'));
      const data = await voidSupplierBill(db, { ...c.req.valid('json'), ...writeActorOf(c), billId: c.req.valid('param').id, canDeleteLinkedAssets });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/purchases/payments/{id}/void', tag: 'Purchases & Payables',
      summary: 'Voided supplier payment, restored bill payables, posted reversing JN', params: idParamSchema, body: voidDocumentSchema,
    }),
    async (c) => {
      const data = await voidSupplierPayment(db, { ...c.req.valid('json'), ...writeActorOf(c), paymentId: c.req.valid('param').id });

      return c.json({ ok: true, ...data });
    }
  );

  return router;
}
