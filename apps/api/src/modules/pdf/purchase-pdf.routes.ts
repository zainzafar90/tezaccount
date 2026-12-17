import { OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { TezAccountDb } from '@tezaccount/db';
import { actorOf, apiRoute, idParamSchema } from '../../infra/route-helpers.js';
import { assertActorPermission, assertAnyPermission, type ApiEnv } from '../../infra/tenant-context.js';
import { getSupplierBillDetail, getSupplierPaymentDetail } from '../purchases/purchase-detail-and-statement.query.js';
import { getSupplierStatement } from '../purchases/supplier-statement.query.js';
import { assertCostAccess } from './pdf-access.helper.js';
import { getOrRenderScopedPdf } from './pdf-cache.helper.js';
import { sendPdf } from './pdf-core.helper.js';
import { isTruthyFlag, statementPdfQuery, voucherPdfQuery, voucherTemplate } from './pdf-request.schema.js';
import { renderCachedStatementPdf } from './statement-pdf.renderer.js';
import { renderSupplierBillPdf, renderSupplierPaymentPdf } from './voucher-pdf.renderer.js';

const DOCS = 'Documents & PDF';
const PURCHASES = 'Purchases & Payables';
const BILL_SCOPES = ['supplier_bills', 'supplier_credits'];

async function assertPurchaseAccess(db: TezAccountDb, c: Context<ApiEnv>, scope: string | string[]) {
  if (typeof scope === 'string') {
    assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), scope, 'view');
  } else {
    assertAnyPermission(c.get('permissions'), c.get('isOrgAdmin'), scope, 'view');
  }

  await assertCostAccess(db, c.get('organizationId'), actorOf(c));
}

export function createPurchasePdfRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(apiRoute({ method: 'get', path: '/api/purchases/bills/{id}/detail', tag: PURCHASES, summary: 'Supplier bill detail', params: idParamSchema }), async (c) => {
    await assertPurchaseAccess(db, c, BILL_SCOPES);

    return c.json(await getSupplierBillDetail(db, c.get('organizationId'), c.req.valid('param').id, actorOf(c)));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/purchases/bills/{id}/pdf', tag: DOCS, summary: 'Backend vector PDF for Supplier Bill / Credit (VI/VC)', params: idParamSchema, query: voucherPdfQuery }), async (c) => {
    await assertPurchaseAccess(db, c, BILL_SCOPES);
    const { template, download } = c.req.valid('query');
    const tpl = voucherTemplate(template);
    const d = await getSupplierBillDetail(db, c.get('organizationId'), c.req.valid('param').id, actorOf(c));
    const bytes = await getOrRenderScopedPdf('vi', c.get('organizationId'), { tpl, d }, () => renderSupplierBillPdf(d, tpl));

    return sendPdf(bytes, d.bill.billNumber, isTruthyFlag(download));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/purchases/payments/{id}/detail', tag: PURCHASES, summary: 'Supplier payment detail', params: idParamSchema }), async (c) => {
    await assertPurchaseAccess(db, c, 'supplier_payments');

    return c.json(await getSupplierPaymentDetail(db, c.get('organizationId'), c.req.valid('param').id));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/purchases/payments/{id}/pdf', tag: DOCS, summary: 'Backend vector PDF for Supplier Payment (VP/VPW)', params: idParamSchema, query: voucherPdfQuery }), async (c) => {
    await assertPurchaseAccess(db, c, 'supplier_payments');
    const { template, download } = c.req.valid('query');
    const tpl = voucherTemplate(template);
    const d = await getSupplierPaymentDetail(db, c.get('organizationId'), c.req.valid('param').id);
    const bytes = await getOrRenderScopedPdf('vp', c.get('organizationId'), { tpl, d }, () => renderSupplierPaymentPdf(d, tpl));

    return sendPdf(bytes, d.payment.voucherNo, isTruthyFlag(download));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/purchases/suppliers/{id}/statement', tag: PURCHASES, summary: 'Running-balance supplier statement', params: idParamSchema, query: statementPdfQuery }), async (c) => {
    await assertPurchaseAccess(db, c, 'suppliers');
    const { fromDate, toDate, detailed } = c.req.valid('query');

    return c.json(await getSupplierStatement(db, c.get('organizationId'), c.req.valid('param').id, { fromDate, toDate, detailed: isTruthyFlag(detailed) }));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/purchases/suppliers/{id}/statement/pdf', tag: DOCS, summary: 'Backend vector PDF for Supplier Statement', params: idParamSchema, query: statementPdfQuery }), async (c) => {
    await assertPurchaseAccess(db, c, 'suppliers');
    const { fromDate, toDate, detailed, download } = c.req.valid('query');
    const stmt = await getSupplierStatement(db, c.get('organizationId'), c.req.valid('param').id, { fromDate, toDate, detailed: isTruthyFlag(detailed) });
    const bytes = await renderCachedStatementPdf('stmt-s', c.get('organizationId'), 'supplier', { ...stmt, party: stmt.supplier }, toDate);

    return sendPdf(bytes, `${stmt.supplier.accountNumber}-statement`, isTruthyFlag(download));
  });

  return router;
}
