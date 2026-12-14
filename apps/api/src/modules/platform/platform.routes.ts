import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  configureIntegrationSchema,
  octalImportSchema,
  portalPaymentNotifySchema,
  queueOutboundMessageSchema,
  toggleOrgAddonSchema,
  updateOrgPlanSchema,
} from '@tezaccount/shared';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { requireOrgAdmin, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { getPublicKhataByToken } from '../khata/public-khata.query.js';
import { serializeSafeCsv } from '../reports/ooxml-xlsx.js';
import {
  configureIntegration,
  ingestShopifyWebhookOrder,
  submitPublicPortalPaymentProof,
} from './integrations.service.js';
import { createMessageCenterRoutes } from './message-center.routes.js';
import { createSmsLogRoutes } from './sms-log.routes.js';
import { createShopifyOrderRoutes } from './shopify-orders.routes.js';
import { runOctalDataImport } from './octal-importer.service.js';
import { getPlatformOverview, toggleOrganizationAddon, updateOrganizationPlan } from './saas-plans.service.js';
import { apiRoute, writeActorOf } from '../../infra/route-helpers.js';

const tokenParam = z.object({ token: z.string().min(8).max(128) });
const slugParam = z.object({ orgSlug: z.string().min(2).max(120) });

export function createPlatformRoutes(db: TezAccountDb, adminDb: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/platform/overview', requireRoles('owner', 'manager'));
  router.post('/api/platform/plan', requireRoles('owner'), requireOrgAdmin());
  router.post('/api/platform/addons', requireRoles('owner'), requireOrgAdmin());
  router.post('/api/platform/integrations', requireRoles('owner', 'manager'));
  router.post('/api/platform/import', requireRoles('owner', 'manager'));
  router.post('/api/platform/messages', requireRoles('owner', 'manager', 'clerk'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/platform/overview', tag: 'Platform & SaaS', summary: 'SaaS plans, addons, integrations, messages, imports, portal proofs' }),
    async (c) => c.json(await getPlatformOverview(db, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/platform/plan', tag: 'Platform & SaaS', summary: 'Updated organization SaaS plan', body: updateOrgPlanSchema }),
    async (c) => {
      const data = await updateOrganizationPlan(adminDb, db, {
        ...c.req.valid('json'), organizationId: c.get('organizationId'),
        actorId: c.get('actorId'), billingAdminToken: c.req.header('X-Billing-Admin-Token'),
      });

      return c.json({ ok: true, subscription: data });
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/platform/addons', tag: 'Platform & SaaS', summary: 'Toggled SaaS add-on', body: toggleOrgAddonSchema }),
    async (c) => {
      const data = await toggleOrganizationAddon(db, {
        ...c.req.valid('json'), organizationId: c.get('organizationId'),
        actorId: c.get('actorId'), billingAdminToken: c.req.header('X-Billing-Admin-Token'),
      });

      return c.json({ ok: true, addon: data });
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/platform/integrations', tag: 'Platform & SaaS', summary: 'Configured integration provider', body: configureIntegrationSchema }),
    async (c) => {
      const body = c.req.valid('json');
      const data = await configureIntegration(db, { ...body, organizationId: c.get('organizationId'), actorId: c.get('actorId') });

      return c.json({ ok: true, integration: data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/platform/messages', tag: 'Platform & SaaS', summary: 'Outbound delivery is disabled',
      body: queueOutboundMessageSchema, responses: { 409: { description: 'Outbound delivery is disabled' } },
    }),
    async () => {
      throw new DomainError('Message delivery is disabled', 409, 'DELIVERY_DISABLED');
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/platform/import', tag: 'Platform & SaaS', summary: 'Validated or imported Octal CSV dataset', status: 201,
      body: octalImportSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const data = await runOctalDataImport(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, import: data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/public/khata/{token}/notify-payment', tag: 'Public Portal', summary: 'Submitted customer portal payment proof',
      status: 201, params: tokenParam, body: portalPaymentNotifySchema,
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await submitPublicPortalPaymentProof(adminDb, db, { ...body, token });

      return c.json({ ok: true, paymentProof: data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/public/khata/{token}/export.csv', tag: 'Public Portal',
      summary: 'Download formula-safe CSV statement for public Khata customer', params: tokenParam,
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const data = await getPublicKhataByToken(adminDb, db, token);

      if (!data) {
        throw new NotFoundError('Khata statement link not found');
      }

      const csv = serializeSafeCsv(
        [
          { key: 'invoiceNumber', label: 'Invoice #', type: 'string' },
          { key: 'invoiceDate', label: 'Date', type: 'string' },
          { key: 'dueDate', label: 'Due Date', type: 'string' },
          { key: 'total', label: 'Total', type: 'number' },
          { key: 'paid', label: 'Paid', type: 'number' },
          { key: 'balanceDue', label: 'Balance Due', type: 'number' },
          { key: 'status', label: 'Status', type: 'string' },
        ],
        data.party.invoices.map((i) => ({
          invoiceNumber: i.invoiceNumber,
          invoiceDate: i.invoiceDate,
          dueDate: i.dueDate,
          total: i.total,
          paid: i.paid,
          balanceDue: i.balanceDue,
          status: i.status,
        }))
      );

      const safeAcc = data.party.accountNumber.replace(/[^a-zA-Z0-9_-]/g, '_');

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="khata-${safeAcc}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/public/webhooks/shopify/{orgSlug}', tag: 'Public Portal',
      summary: 'Ingested HMAC-verified Shopify order into Sales Orders', status: 201, params: slugParam,
    }),
    async (c) => {
      const { orgSlug } = c.req.valid('param');
      const rawBody = await c.req.text();
      const data = await ingestShopifyWebhookOrder(adminDb, db, {
        orgSlug,
        rawBody,
        signatureHeader: c.req.header('X-Shopify-Hmac-Sha256'),
      });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.route('/', createMessageCenterRoutes(db));
  router.route('/', createSmsLogRoutes(db));

  return router.route('/', createShopifyOrderRoutes(db));
}
