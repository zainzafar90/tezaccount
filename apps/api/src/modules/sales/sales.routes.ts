import { invoiceActor } from './invoice-guard.helper.js';
import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  batchCreateInvoicesSchema, createCombinedInvoiceSchema, createSalesCreditSchema, documentDraftPostingSchema,
  createSalesOrderSchema, createSalesPipelineDocSchema, dispatchSalesOrderSchema, isoDateSchema } from '@tezaccount/shared';
import { parseListPageQuery } from '../../infra/pagination.helper.js';
import { assertActorPermission, assertPermissionOrRole, requireAnyPermission, requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { batchCreateInvoices, createCombinedInvoice } from './combined-invoice.service.js';
import { createSalesCreditNote } from './sales-credit.service.js';
import { markSalesOrderFulfilled } from './sales-order-progress.js';
import { createSalesOrder, listSalesOrders } from './sales-order.service.js';
import { convertQuoteToSalesOrder, convertSalesOrderToInvoice, dispatchSalesOrderGdn } from './sales-pipeline-actions.service.js';
import { createSalesPipelineDoc, getSalesPipelineOverview } from './sales-pipeline.service.js';
import { getSalesInvoiceDetail } from './sales-invoice-detail.query.js';
import { listSalesInvoicesRegister } from './sales-register.service.js';
import { actorOf, apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

const invoiceOrderBody = z.object({ dispatchId: z.string().uuid().optional(), invoiceDate: isoDateSchema, dueDate: isoDateSchema.optional(), expectedVersion: z.number().int().positive().optional() });

export function createSalesRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/sales/pipeline', requireAnyPermission(['sales_quotations', 'sales_orders', 'gdn', 'sales_invoices', 'sales_credits'], 'view'));
  router.get('/api/sales/invoices', requireAnyPermission(['sales_invoices', 'sales_credits'], 'view'));
  router.get('/api/sales/invoices/:id/detail', requireAnyPermission(['sales_invoices', 'sales_credits'], 'view'));
  router.get('/api/sales/orders', requirePermission('sales_orders', 'view'));
  router.post('/api/sales/*', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/sales/invoices', requirePermission('sales_invoices', 'add'));
  router.post('/api/sales/invoices/batch', requirePermission('sales_invoices', 'add'));
  router.post('/api/sales/orders/:id/invoice', requirePermission('sales_invoices', 'add'));
  router.post('/api/sales/orders', requirePermission('sales_orders', 'add'));
  router.post('/api/sales/credits', requirePermission('sales_credits', 'add'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/sales/pipeline', tag: 'Sales & Tranches', summary: 'SQ/SO/GDN/SI pipeline overview' }),
    async (c) => c.json(await getSalesPipelineOverview(db, c.get('organizationId'), { isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') }))
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/pipeline', tag: 'Sales & Tranches', summary: 'Created SQ quotation or SO order with 3-way lines', status: 201,
      body: createSalesPipelineDocSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');

      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), body.docType === 'SQ' ? 'sales_quotations' : 'sales_orders', 'add');
      const data = await createSalesPipelineDoc(db, { ...body, ...invoiceActor(c.var), idempotencyKey: c.req.header('Idempotency-Key') });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/quotes/{id}/convert', tag: 'Sales & Tranches', summary: 'Converted SQ quote to SO order', status: 201,
      params: idParamSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const data = await convertQuoteToSalesOrder(db, { ...writeActorOf(c), quoteId: id });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/orders/{id}/dispatch', tag: 'Sales & Tranches', summary: 'Issued GDN dispatch note for sales order',
      status: 201, params: idParamSchema, body: dispatchSalesOrderSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await dispatchSalesOrderGdn(db, { ...body, ...writeActorOf(c), orderId: id });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/orders/{id}/invoice', tag: 'Sales & Tranches', summary: 'Converted SO order to posted SI invoice',
      status: 201, params: idParamSchema, body: invoiceOrderBody,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await convertSalesOrderToInvoice(db, { ...body, ...invoiceActor(c.var), orderId: id, idempotencyKey: c.req.header('Idempotency-Key') });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/credits', tag: 'Sales & Tranches',
      summary: 'Posted SC sales credit note with restock & division slice adjustment', status: 201, body: createSalesCreditSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const perms = c.get('permissions');
      const isAdmin = c.get('isOrgAdmin');
      const role = c.get('actorRole');

      if (body.refundMode === 'cash_refund') {
        assertPermissionOrRole(perms, isAdmin, role, 'customer_refunds', 'add', 'owner', 'manager', 'clerk');
      }

      const canPostCashRefund = isAdmin || (perms !== undefined ? (perms.customer_refunds ?? []).includes('add') : ['owner', 'manager', 'clerk'].includes(role));
      const data = await createSalesCreditNote(db, { ...body, ...writeActorOf(c), canPostCashRefund });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/sales/invoices', tag: 'Sales & Tranches', summary: 'Sales invoices and credit notes register' }),
    async (c) => {
      const page = parseListPageQuery(c.req.query());

      return c.json(await listSalesInvoicesRegister(db, c.get('organizationId'), page.isActive ? page : undefined, { isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') }));
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/sales/invoices/{id}/detail', tag: 'Sales & Tranches',
      summary: 'Printable invoice/credit detail with GL & FIFO trace', params: idParamSchema,
    }),
    async (c) => c.json(await getSalesInvoiceDetail(db, c.get('organizationId'), c.req.valid('param').id, actorOf(c)))
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/invoices/batch', tag: 'Sales & Tranches', summary: 'Atomically posted batch of sales invoices', status: 201,
      body: batchCreateInvoicesSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');

      if (body.invoices.some((inv) => inv.overrideCreditLimit)) {
        assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'credit_limit_override', 'approve', 'owner', 'manager');
      }

      if (body.invoices.some((inv) => Boolean(inv.inlineReceipt || inv.inlineReceipts))) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'tranche_receipts', 'add');
      }

      const data = await batchCreateInvoices(db, { ...body, ...writeActorOf(c), isOrgAdmin: c.var.isOrgAdmin, permissions: c.var.permissions });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/invoices', tag: 'Sales & Tranches', summary: 'Posted combined multi-division invoice', status: 201,
      body: createCombinedInvoiceSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');

      if (body.overrideCreditLimit) {
        assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'credit_limit_override', 'approve', 'owner', 'manager');
      }

      if (body.inlineReceipt || body.inlineReceipts) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'tranche_receipts', 'add');
      }

      const { invoice, replayed } = await createCombinedInvoice(db, { ...body, ...writeActorOf(c), isOrgAdmin: c.var.isOrgAdmin, permissions: c.var.permissions });

      return c.json({ ok: true, invoiceNumber: invoice.invoiceNumber, invoiceId: invoice.id, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/sales/orders', tag: 'Sales & Tranches', summary: 'List sales orders' }),
    async (c) => c.json(await listSalesOrders(db, c.get('organizationId'), c.req.query(), { isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') }))
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/sales/orders', tag: 'Sales & Tranches', summary: 'Created sales order', status: 201, body: createSalesOrderSchema }),
    async (c) => {
      const body = c.req.valid('json');
      const { order, replayed } = await createSalesOrder(db, { ...body, ...invoiceActor(c.var), idempotencyKey: c.req.header('Idempotency-Key') });

      return c.json({ ok: true, order, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/sales/orders/{id}/fulfill', tag: 'Sales & Tranches', summary: 'Marked sales order fulfilled', params: idParamSchema }),
    async (c) => c.json({ ok: true, order: await markSalesOrderFulfilled(db, { ...writeActorOf(c), orderId: c.req.valid('param').id }) })
  );

  return router;
}
