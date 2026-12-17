import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { logWarrantyClaimSchema, settleQuarantineLotSchema, settleSupplierRmaSchema } from '@tezaccount/shared';
import { parseListPageQuery } from '../../infra/pagination.helper.js';
import { splitCsv } from '../../infra/query-list.helper.js';
import { requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { listWarrantyClaims, type ClaimStatusFilter } from './claims-list.query.js';
import { settleQuarantineLot } from './quarantine-lot-rma.service.js';
import { settleSupplierRma } from './supplier-rma.service.js';
import { logWarrantyClaim } from './warranty-claim.service.js';
import { apiRoute, writeActorOf } from '../../infra/route-helpers.js';

const CLAIM_STATUS_FILTERS = new Set(['all', 'open', 'settled', 'rejected']);

export function createClaimsRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/claims', requirePermission('customer_claims', 'view'));
  router.post('/api/claims', requireRoles('owner', 'manager', 'clerk'), requirePermission('customer_claims', 'add'));
  router.post('/api/claims/settle-rma', requireRoles('owner', 'manager'), requirePermission('supplier_rma', 'approve'));
  router.post('/api/claims/settle-quarantine-lot', requireRoles('owner', 'manager'), requirePermission('supplier_rma', 'approve'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/claims', tag: 'Warranty & Claims RMA', summary: 'Tenant-scoped customer warranty claims register' }),
    async (c) => {
      const page = parseListPageQuery({
        limit: c.req.query('limit'),
        offset: c.req.query('offset'),
        q: c.req.query('q'),
        customerId: c.req.query('customerId'),
        customerIds: c.req.query('customerIds'),
        sortBy: c.req.query('sortBy'),
        sortDir: c.req.query('sortDir'),
      });
      const rawStatus = c.req.query('status') ?? 'all';
      const status = CLAIM_STATUS_FILTERS.has(rawStatus) ? (rawStatus as ClaimStatusFilter) : 'all';
      const statuses = splitCsv(c.req.query('statuses'))?.filter((s): s is ClaimStatusFilter => CLAIM_STATUS_FILTERS.has(s));
      const claimNumber = c.req.query('claimNumber')?.trim().slice(0, 80) || undefined;

      return c.json(await listWarrantyClaims(db, c.get('organizationId'), {
        limit: page.limit,
        offset: page.offset,
        q: page.q,
        claimNumber,
        status,
        statuses,
        customerId: page.customerId,
        customerIds: page.customerIds,
        sortBy: page.sortBy,
        sortDir: page.sortDir,
      }));
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/claims', tag: 'Warranty & Claims RMA',
      summary: 'Logged warranty claim with quarantine stock & Pro-Rata/Clearing adjustment', body: logWarrantyClaimSchema,
      responses: {
        201: { description: 'Logged warranty claim with quarantine stock & Pro-Rata/Clearing adjustment' },
        400: { description: 'Validation or expired warranty error' },
        403: { description: 'Manager or owner role required for expired warranty override' },
        409: { description: 'Idempotency or state conflict' },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { claim, eligibility, replayed } = await logWarrantyClaim(db, { ...body, ...writeActorOf(c), actorCanOverrideWarranty: c.get('canOverrideWarranty') });

      return c.json(
        { ok: true, claimId: claim.id, claimNumber: claim.claimNumber, eligibilityStatus: eligibility.status, replayed },
        201
      );
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/claims/settle-rma', tag: 'Warranty & Claims RMA', summary: 'Settled Supplier RMA against Quarantine Claim Stock',
      body: settleSupplierRmaSchema,
      responses: {
        200: { description: 'Settled Supplier RMA against Quarantine Claim Stock' },
        400: { description: 'Validation error' },
        409: { description: 'Illegal state transition or quarantine stock depleted' },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const result = await settleSupplierRma(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, ...result });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/claims/settle-quarantine-lot', tag: 'Warranty & Claims RMA',
      summary: 'Settled standalone quarantine stock lot via supplier replacement, credit, or write-off', body: settleQuarantineLotSchema,
      responses: {
        200: { description: 'Settled standalone quarantine stock lot via supplier replacement, credit, or write-off' },
        400: { description: 'Validation error' },
        409: { description: 'Lot linked to open claim or quarantine stock depleted' },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const result = await settleQuarantineLot(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, ...result });
    }
  );

  return router;
}
