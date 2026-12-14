import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  allocateReceiptAdvanceSchema,
  offsetSalesCreditSchema,
  recordTranchePaymentSchema,
  documentDraftPostingSchema,
} from '@tezaccount/shared';
import { requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { offsetSalesCreditNote } from './credit-offset.service.js';
import { allocateReceiptAdvance } from './receipt-advance-allocate.service.js';
import { recordTranchePayment } from './tranche-payment.service.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createTranchesRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/sales/tranches', requireRoles('owner', 'manager', 'clerk'), requirePermission('tranche_receipts', 'add'));
  router.post('/api/sales/receipts/:id/allocate', requireRoles('owner', 'manager', 'clerk'), requirePermission('tranche_receipts', 'add'));
  router.post('/api/sales/credits/:id/offset', requireRoles('owner', 'manager', 'clerk'), requirePermission('sales_credits', 'modify'));

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/tranches', tag: 'Sales & Tranches', summary: 'Recorded receipt and posted division allocations', status: 201,
      body: recordTranchePaymentSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { receipt, voucherNo, replayed } = await recordTranchePayment(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, voucherNo, receiptId: receipt.id, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/receipts/{id}/allocate', tag: 'Sales & Tranches',
      summary: 'Applied unallocated receipt advance to open invoices', status: 201, params: idParamSchema, body: allocateReceiptAdvanceSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await allocateReceiptAdvance(db, { ...body, receiptId: id, ...writeActorOf(c) });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/credits/{id}/offset', tag: 'Sales & Tranches',
      summary: 'Applied remaining credit note balance to an open invoice', status: 201, params: idParamSchema, body: offsetSalesCreditSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await offsetSalesCreditNote(db, { ...body, creditId: id, ...writeActorOf(c) });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  return router;
}
