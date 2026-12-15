import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { NotFoundError } from '../../infra/errors.js';
import { actorOf, apiRoute, idParamSchema } from '../../infra/route-helpers.js';
import { requireAnyPermission, requirePermission, type ApiEnv } from '../../infra/tenant-context.js';
import { resolvePublicKhataToken } from '../khata/public-khata-token.query.js';
import { getSalesInvoiceDetail } from '../sales/sales-invoice-detail.query.js';
import { getSalesReceiptDetail } from '../sales/sales-receipt-detail.query.js';
import { getCustomerStatement } from '../sales/sales-receipts-and-statement.query.js';
import { createDocumentPdfRoutes } from './document-pdf.routes.js';
import { renderSalesInvoicePdf, type InvoicePdfTemplate } from './invoice-pdf.renderer.js';
import { assertCostAccess } from './pdf-access.helper.js';
import { getOrRenderScopedPdf } from './pdf-cache.helper.js';
import { sendPdf } from './pdf-core.helper.js';
import { invoicePdfQuery, isTruthyFlag, statementPdfQuery, voucherPdfQuery, voucherTemplate } from './pdf-request.schema.js';
import { createPurchasePdfRoutes } from './purchase-pdf.routes.js';
import { renderCachedStatementPdf } from './statement-pdf.renderer.js';
import { renderSalesReceiptPdf } from './voucher-pdf.renderer.js';

const DOCS = 'Documents & PDF';
const INVOICE_TEMPLATES: Record<z.infer<typeof invoicePdfQuery>['template'], InvoicePdfTemplate> = {
  a4: 'a4', a4_en: 'a4', mini: 'mini80mm', mini80mm: 'mini80mm', urdu: 'urdu', delivery_note: 'delivery_note', journal_fifo: 'journal_fifo',
};

export function createPdfRoutes(db: TezAccountDb, adminDb?: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.route('/', createDocumentPdfRoutes(db));
  router.get('/api/sales/invoices/:id/pdf', requireAnyPermission(['sales_invoices', 'sales_credits'], 'view'));
  router.get('/api/sales/receipts/:id/*', requirePermission('tranche_receipts', 'view'));
  router.get('/api/sales/customers/:id/statement/pdf', requireAnyPermission(['sales_invoices', 'tranche_receipts', 'combined_statements'], 'view'));

  if (adminDb) {
    const params = z.object({ token: z.string().min(8).max(128) });

    router.openapi(apiRoute({ method: 'get', path: '/api/public/khata/{token}/statement.pdf', tag: 'Public Portal', summary: 'Backend vector PDF statement for public Khata customer', params, query: statementPdfQuery }), async (c) => {
      const { fromDate, toDate, detailed, download } = c.req.valid('query');
      const match = await resolvePublicKhataToken(adminDb, c.req.valid('param').token);

      if (!match) {
        throw new NotFoundError('Khata statement link not found');
      }

      const source = await getCustomerStatement(db, match.organizationId, match.customerId, { fromDate, toDate, detailed: isTruthyFlag(detailed) });
      const stmt = { ...source, rows: source.rows.map(row => ({ ...row, notes: undefined })) };
      const bytes = await renderCachedStatementPdf('stmt-public-c', match.organizationId, 'customer', { ...stmt, party: stmt.customer }, toDate);

      return sendPdf(bytes, `${stmt.customer.accountNumber}-statement`, isTruthyFlag(download), 'no-store');
    });
  }

  router.openapi(apiRoute({ method: 'get', path: '/api/sales/invoices/{id}/pdf', tag: DOCS, summary: 'Backend vector PDF for Sales Invoice / Credit Note', params: idParamSchema, query: invoicePdfQuery }), async (c) => {
    const { template, download } = c.req.valid('query');
    const tpl = INVOICE_TEMPLATES[template];

    if (tpl === 'journal_fifo') {
      await assertCostAccess(db, c.get('organizationId'), actorOf(c));
    }

    const d = await getSalesInvoiceDetail(db, c.get('organizationId'), c.req.valid('param').id, actorOf(c));
    const bytes = await getOrRenderScopedPdf('si', c.get('organizationId'), { tpl, d }, () => renderSalesInvoicePdf(d, tpl));

    return sendPdf(bytes, d.invoice.invoiceNumber, isTruthyFlag(download));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/sales/receipts/{id}/detail', tag: 'Sales & Tranches', summary: 'Customer receipt detail', params: idParamSchema }), async (c) => {
    return c.json(await getSalesReceiptDetail(db, c.get('organizationId'), c.req.valid('param').id));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/sales/receipts/{id}/pdf', tag: DOCS, summary: 'Backend vector PDF for Customer Receipt (SR)', params: idParamSchema, query: voucherPdfQuery }), async (c) => {
    const { template, download } = c.req.valid('query');
    const tpl = voucherTemplate(template);
    const d = await getSalesReceiptDetail(db, c.get('organizationId'), c.req.valid('param').id);
    const bytes = await getOrRenderScopedPdf('sr', c.get('organizationId'), { tpl, d }, () => renderSalesReceiptPdf(d, tpl));

    return sendPdf(bytes, d.receipt.voucherNo, isTruthyFlag(download));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/sales/customers/{id}/statement/pdf', tag: DOCS, summary: 'Backend vector PDF for Customer Statement', params: idParamSchema, query: statementPdfQuery }), async (c) => {
    const { fromDate, toDate, detailed, download } = c.req.valid('query');
    const stmt = await getCustomerStatement(db, c.get('organizationId'), c.req.valid('param').id, { fromDate, toDate, includeClaimItems: true, detailed: isTruthyFlag(detailed) });
    const bytes = await renderCachedStatementPdf('stmt-c', c.get('organizationId'), 'customer', { ...stmt, party: stmt.customer }, toDate);

    return sendPdf(bytes, `${stmt.customer.accountNumber}-statement`, isTruthyFlag(download));
  });

  router.route('/', createPurchasePdfRoutes(db));

  return router;
}
