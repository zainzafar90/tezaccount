import { OpenAPIHono } from '@hono/zod-openapi';
import { withTenantTx, type TezAccountDb } from '@tezaccount/db';
import {
  PURCHASE_REGISTER_OPTIONS,
  createPurchaseOrderSchema,
  createSupplierBillSchema,
  documentDraftPostingSchema,
  createSupplierCreditSchema,
  recordSupplierPaymentSchema,
} from '@tezaccount/shared';
import { DomainError, ForbiddenError } from '../../infra/errors.js';
import { parseListPageQuery } from '../../infra/pagination.helper.js';
import { splitCsv } from '../../infra/query-list.helper.js';
import { assertActorPermission, assertPermissionOrRole, requireAnyPermission, requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { listPurchaseSuppliers } from '../masters/party-directory.query.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { createGoodsReceiptRoutes } from './goods-receipt.routes.js';
import { createPurchaseOrder } from './purchase-order.service.js';
import { getPurchasesOverview } from './purchases.query.js';
import { createSupplierBill } from './supplier-bill.service.js';
import { createSupplierCredit } from './supplier-credit.service.js';
import { recordSupplierPayment } from './supplier-payment.service.js';
import { actorOf, apiRoute, writeActorOf } from '../../infra/route-helpers.js';

export function createPurchasesRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/purchases/suppliers', requirePermission('suppliers', 'view'));
  router.get('/api/purchases/overview', requireAnyPermission(['suppliers', 'purchase_orders', 'supplier_bills', 'supplier_payments', 'supplier_credits'], 'view'));
  router.post('/api/purchases/*', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/purchases/*', async (c, next) => {
    const orgId = c.get('organizationId');
    const hideCost = await withTenantTx(
      db,
      orgId,
      (tx) => isCostHiddenForActorTx(tx, orgId, c.get('actorId'), c.get('actorRole'), c.get('permissions'), c.get('hideCostAndMargin')),
      { accessMode: 'read only' }
    );

    if (hideCost) {
      throw new ForbiddenError('Purchasing cost transactions are restricted by role or member cost policy');
    }

    await next();
  });
  router.route('/', createGoodsReceiptRoutes(db));
  router.post('/api/purchases/orders', requirePermission('purchase_orders', 'add'));
  router.post('/api/purchases/bills', requirePermission('supplier_bills', 'add'));
  router.post('/api/purchases/payments', requirePermission('supplier_payments', 'add'));
  router.post('/api/purchases/credits', requirePermission('supplier_credits', 'add'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/purchases/suppliers', tag: 'Purchases & Payables', summary: 'Paged Suppliers with visible ledger balances' }),
    async (c) => c.json(await listPurchaseSuppliers(db, c.get('organizationId'), c.var, parseListPageQuery(c.req.query())))
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/purchases/overview', tag: 'Purchases & Payables', summary: 'Suppliers, POs, Supplier Bills, and Supplier Payments' }),
    async (c) => {
      const page = parseListPageQuery(c.req.query());
      const rawFilter = c.req.query(page.tab === 'bills' ? 'billType' : 'purchaseStatus')
        ?? c.req.query(page.tab === 'bills' ? 'billTypes' : 'purchaseStatuses');
      const filters = splitCsv(rawFilter);

      if (filters && (!page.tab || filters.some((f) => !PURCHASE_REGISTER_OPTIONS[page.tab as keyof typeof PURCHASE_REGISTER_OPTIONS].some(option => option === f)))) {
        throw new DomainError('Invalid purchase register filter', 400, 'INVALID_PURCHASE_FILTER');
      }

      const active = page.isActive || Boolean(filters);
      const data = await getPurchasesOverview(db, c.get('organizationId'), actorOf(c), active ? { ...page, filters, filter: filters?.[0], registerOnly: c.req.query('registerOnly') === '1' } : undefined);

      return c.json(data);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/purchases/orders', tag: 'Purchases & Payables', summary: 'Created Purchase Order', status: 201,
      body: createPurchaseOrderSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { purchaseOrder, replayed } = await createPurchaseOrder(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, purchaseOrder, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/purchases/bills', tag: 'Purchases & Payables',
      summary: 'Posted Supplier Bill with dual-clock stock lots and FIFO layers', status: 201,
      body: createSupplierBillSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');

      if (body.sourceReceiptId) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'grn', 'view');
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'purchase_orders', 'view');
      }

      if (body.allowOverbilling) {
        assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'po_overbilling', 'approve', 'owner', 'manager');
      }

      if (body.inlinePayment) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'supplier_payments', 'add');
      }

      if (body.expenseLines?.some((line) => Boolean(line.assetMeta) || line.lineRole === 'fixed_asset')) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'asset_register', 'add');
      }

      const { bill, replayed } = await createSupplierBill(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, bill, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/purchases/payments', tag: 'Purchases & Payables', summary: 'Posted Supplier Payment (VP/VPW)', status: 201,
      body: recordSupplierPaymentSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { payment, replayed } = await recordSupplierPayment(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, payment, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/purchases/credits', tag: 'Purchases & Payables', summary: 'Posted Supplier Credit / Purchase Return (VC)',
      status: 201, body: createSupplierCreditSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { credit, replayed } = await createSupplierCredit(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, credit, replayed }, 201);
    }
  );

  return router;
}
