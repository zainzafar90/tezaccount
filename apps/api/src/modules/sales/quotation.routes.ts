import { quotationBillingRoutes } from './quotation-billing.routes.js';
import { invoiceActor } from './invoice-guard.helper.js';
import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { approveQuotationSchema, isoDateSchema, updateQuotationSchema, validListRanges } from '@tezaccount/shared';
import { enumListSchema, splitCsv, uuidListSchema } from '../../infra/query-list.helper.js';
import { assertActorPermission, assertPermissionOrRole, requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { getOrRenderCachedPdf, hashPdfCacheKey } from '../pdf/pdf-cache.helper.js';
import { buildPdfHeaders } from '../pdf/pdf-core.helper.js';
import { renderSalesQuotationPdf, type QuotationPdfTemplate } from '../pdf/quotation-pdf.renderer.js';
import { approveQuotationToInvoice } from './quotation-approve.service.js';
import { getSalesQuotationDetail } from './quotation-detail.query.js';
import { transitionSalesQuotationStatus, updateSalesQuotation } from './quotation-edit.service.js';
import { listSalesQuotations } from './quotation-list.query.js';
import { apiRoute, idParamSchema } from '../../infra/route-helpers.js';

const QUOTE_STATUSES = ['all', 'pending_approval', 'awaiting_acceptance', 'accepted', 'review_rejected', 'customer_declined', 'in_progress', 'ordered', 'invoiced', 'rejected'] as const;

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
  q: z.string().max(120).optional(),
  customerId: z.string().uuid().optional(),
  customerIds: uuidListSchema(50),
  status: z.enum(QUOTE_STATUSES).optional(),
  statuses: enumListSchema(QUOTE_STATUSES),
  dateFrom: isoDateSchema.optional(),
  dateTo: isoDateSchema.optional(),
  mobile: z.string().trim().max(40).optional(),
  docNo: z.string().trim().max(120).optional(),
  numberFrom: z.string().trim().min(1).max(80).optional(),
  numberTo: z.string().trim().min(1).max(80).optional(),
  minAmount: z.string().optional(),
  maxAmount: z.string().optional(),
  sortBy: z.enum(['date', 'number', 'reference', 'customer', 'qty', 'total', 'status', 'updatedAt']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
}).refine(validListRanges);

const quotePdfQuery = z.object({
  template: z.enum(['a4', 'a4_en', 'mini', 'mini80mm', 'urdu']).default('a4'),
  download: z.enum(['0', '1', 'true', 'false']).optional(),
});

function normalizeQuotePdfTemplate(raw: z.infer<typeof quotePdfQuery>['template']): QuotationPdfTemplate {
  if (raw === 'mini' || raw === 'mini80mm') {
    return 'mini80mm';
  }

  return raw === 'urdu' ? 'urdu' : 'a4';
}

export function createQuotationRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.patch('/api/sales/quotes/*', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/sales/quotes/*', requireRoles('owner', 'manager', 'clerk'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/sales/quotes', tag: 'Sales & Tranches', summary: 'Paginated sales quotations register', query: listQuerySchema }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_quotations', 'view');
      const query = c.req.valid('query');
      const customerIds = splitCsv(query.customerIds);
      const statuses = splitCsv<(typeof QUOTE_STATUSES)[number]>(query.statuses);

      return c.json(await listSalesQuotations(db, c.get('organizationId'), { ...query, customerIds, statuses }));
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/sales/quotes/{id}', tag: 'Sales & Tranches', summary: 'Sales quotation detail with customer credit & line items',
      params: idParamSchema,
    }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_quotations', 'view');

      return c.json(await getSalesQuotationDetail(db, c.get('organizationId'), c.req.valid('param').id, { actorRole: c.get('actorRole'), isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') }));
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/sales/quotes/{id}/pdf', tag: 'Documents & PDF', summary: 'Backend vector PDF for Sales Quotation',
      params: idParamSchema, query: quotePdfQuery,
    }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_quotations', 'print');
      const { id } = c.req.valid('param');
      const { template, download } = c.req.valid('query');
      const tpl = normalizeQuotePdfTemplate(template);
      const detail = await getSalesQuotationDetail(db, c.get('organizationId'), id, { actorRole: c.get('actorRole'), isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') });
      const key = hashPdfCacheKey('sq', c.get('organizationId'), { tpl, version: detail.quotation.version, detail });
      const bytes = await getOrRenderCachedPdf(key, () => renderSalesQuotationPdf(detail, tpl));
      const isDownload = download === '1' || download === 'true';

      return new Response(new Uint8Array(bytes), { status: 200, headers: buildPdfHeaders(detail.quotation.docNumber, isDownload) });
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/sales/quotes/{id}', tag: 'Sales & Tranches', summary: 'Updated in-progress quotation', params: idParamSchema,
      body: updateQuotationSchema,
    }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_quotations', 'modify');
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await updateSalesQuotation(db, { ...body, ...invoiceActor(c.var), quoteId: id });

      return c.json({ ok: true, ...data });
    }
  );

  router.post('/api/sales/quotes/:id/approve', requirePermission('sales_quotations', 'approve'));
  router.openapi(
    apiRoute({
      method: 'post', path: '/api/sales/quotes/{id}/approve', tag: 'Sales & Tranches', summary: 'Approved quotation directly to posted sales invoice',
      status: 201, params: idParamSchema, body: approveQuotationSchema,
    }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_invoices', 'add');
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');

      if (body.overrideCreditLimit) {
        assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'credit_limit_override', 'approve', 'owner', 'manager');
      }

      if (body.inlineReceipt) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'tranche_receipts', 'add');
      }

      const data = await approveQuotationToInvoice(db, {
        ...body, ...invoiceActor(c.var), quoteId: id,
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/sales/quotes/{id}/reject', tag: 'Sales & Tranches', summary: 'Rejected quotation', params: idParamSchema }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_quotations', 'modify');
      const data = await transitionSalesQuotationStatus(db, {
        organizationId: c.get('organizationId'),
        quoteId: c.req.valid('param').id,
        action: 'reject',
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/sales/quotes/{id}/reopen', tag: 'Sales & Tranches', summary: 'Reopened rejected quotation', params: idParamSchema }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'sales_quotations', 'modify');
      const data = await transitionSalesQuotationStatus(db, {
        organizationId: c.get('organizationId'),
        quoteId: c.req.valid('param').id,
        action: 'reopen',
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  router.route('/', quotationBillingRoutes(db));

  return router;
}
