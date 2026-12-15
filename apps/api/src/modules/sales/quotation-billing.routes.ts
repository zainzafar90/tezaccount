import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { billingActionSchema, billingPolicySchema } from '@tezaccount/shared';
import { requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { invoiceActor } from './invoice-guard.helper.js';
import { approveQuotationToInvoice } from './quotation-approve.service.js';
import { billingDetails, billingPermissions, requireBillingAccess } from './quotation-billing-context.js';
import { reviewQuoteBilling, saveBillingPolicy } from './quotation-billing.service.js';
import { convertQuoteToSalesOrder } from './sales-pipeline-actions.service.js';
import { idParamSchema } from '../../infra/route-helpers.js';

const policy = '/api/sales/quotation-policy';
const billing = '/api/sales/quotes/{id}/billing';

export function quotationBillingRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.use(policy, requirePermission('sales_quotations', 'view'));
  router.use('/api/sales/quotes/:id/billing', requirePermission('sales_quotations', 'view'));
  router.post(policy, requireRoles('owner', 'manager'));
  router.post('/api/sales/quotes/:id/billing', requireRoles('owner', 'manager', 'clerk'));

  router.openapi(createRoute({
    method: 'get', path: policy, responses: { 200: { description: 'Quotation billing controls' } },
  }), async c => c.json(await billingDetails(db, c.var)));

  router.openapi(createRoute({
    method: 'post', path: policy,
    request: { body: { content: { 'application/json': { schema: billingPolicySchema } } } },
    responses: { 200: { description: 'Revised Quotation billing controls' } },
  }), async c => c.json(await saveBillingPolicy(db, c.var, c.req.valid('json'), c.req.header('Idempotency-Key'))));

  router.openapi(createRoute({
    method: 'get', path: billing, request: { params: idParamSchema }, responses: { 200: { description: 'Quotation billing terms and active request' } },
  }), async c => c.json(await billingDetails(db, c.var, c.req.valid('param').id)));

  router.openapi(createRoute({
    method: 'post', path: billing,
    request: { params: idParamSchema, body: { content: { 'application/json': { schema: billingActionSchema } } } },
    responses: { 200: { description: 'Quotation billing result' }, 201: { description: 'Posted linked Sales Invoice or Sales Order' } },
  }), async c => {
    const actor = c.var;
    const input = c.req.valid('json');
    const quoteId = c.req.valid('param').id;
    const idempotencyKey = c.req.header('Idempotency-Key');
    const access = billingPermissions(actor);
    const context = { ...invoiceActor(actor), quoteId, idempotencyKey };

    if (input.action === 'invoice') {
      requireBillingAccess(access.canInvoice);

      return c.json(await approveQuotationToInvoice(db, {
        ...context, billingRequestId: input.requestId, invoiceDate: input.invoiceDate, overrideCreditLimit: false,
      }), 201);
    }

    if (input.action === 'order') {
      requireBillingAccess(access.canOrder);

      return c.json(await convertQuoteToSalesOrder(db, { ...context, billingRequestId: input.requestId }), 201);
    }

    return c.json(await reviewQuoteBilling(db, actor, quoteId, input, idempotencyKey));
  });

  return router;
}
