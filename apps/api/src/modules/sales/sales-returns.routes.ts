import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { ForbiddenError } from '../../infra/errors.js';
import { hasActorPermission, type ApiEnv } from '../../infra/tenant-context.js';
import { listReturnableInvoiceLines } from './returnable-lines.query.js';

const returnableLinesQuerySchema = z.object({
  customerId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  invoiceId: z.string().uuid().optional(),
  lineId: z.string().uuid().optional(),
  q: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export function createSalesReturnsRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(
    createRoute({
      method: 'get',
      path: '/api/sales/returnable-lines',
      tags: ['Sales & Tranches'],
      request: { query: returnableLinesQuerySchema },
      responses: {
        200: { description: 'Returnable and claimable sales invoice lines sorted by open balance priority' },
      },
    }),
    async (c) => {
      const actor = { permissions: c.get('permissions'), isOrgAdmin: c.get('isOrgAdmin') };
      const allowed = hasActorPermission(actor, 'sales_invoices', 'view')
        || hasActorPermission(actor, 'sales_credits', 'add')
        || hasActorPermission(actor, 'customer_claims', 'add');

      if (!allowed) {
        throw new ForbiddenError('Permission denied: requires sales_invoices.view, sales_credits.add, or customer_claims.add');
      }

      return c.json(await listReturnableInvoiceLines(db, c.get('organizationId'), c.req.valid('query')));
    }
  );

  return router;
}
