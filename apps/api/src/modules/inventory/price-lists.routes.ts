import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  assignPriceListCustomersSchema,
  createPriceListSchema,
  updatePriceListSchema,
  upsertPriceListRatesSchema,
} from '@tezaccount/shared';
import {
  assertActorPermission, requireAnyPermission, requirePermission, requireRoles, type ApiEnv,
} from '../../infra/tenant-context.js';
import { serializeSafeCsv } from '../reports/ooxml-xlsx.js';
import {
  assignPriceListCustomers, createPriceList, removePriceListRate, updatePriceList, upsertPriceListRates,
} from './price-lists.service.js';
import {
  getPriceListById, getPriceListCustomers, getPriceListExport, getPriceListOptions, getPriceListProducts, getPriceListsOverview,
} from './price-lists.query.js';
import { apiRoute, idParamSchema } from '../../infra/route-helpers.js';

const PRICE_LIST_OPTION_RESOURCES = ['products', 'pos_counter', 'sales_invoices', 'sales_quotations', 'sales_orders'];
const PRICE_LIST_OPTION_ADD_GRANTS: ReadonlyArray<readonly [string, string]> = [
  ['pos_counter', 'add'],
  ['sales_invoices', 'add'],
  ['sales_quotations', 'add'],
  ['sales_orders', 'add'],
];
const pageQuery = z.object({
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
const rateParam = z.object({ id: z.string().uuid(), productId: z.string().uuid() });

export function createPriceListsRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/inventory/price-lists', requirePermission('products', 'view'));
  router.get('/api/inventory/price-lists/options', requireAnyPermission(PRICE_LIST_OPTION_RESOURCES, 'view', undefined, PRICE_LIST_OPTION_ADD_GRANTS));
  router.get('/api/inventory/price-lists/:id/products', requirePermission('products', 'view'));
  router.get('/api/inventory/price-lists/:id/customers', requirePermission('products', 'view'));
  router.get('/api/inventory/price-lists/:id/export.csv', requirePermission('products', 'view'));
  router.post('/api/inventory/price-lists', requireRoles('owner', 'manager'));
  router.put('/api/inventory/price-lists/*', requireRoles('owner', 'manager'));
  router.patch('/api/inventory/price-lists/*', requireRoles('owner', 'manager'));
  router.delete('/api/inventory/price-lists/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/price-lists', tag: 'Inventory', summary: 'Paged wholesale price lists with assignment and rate counts',
      query: pageQuery.extend({ selectedId: z.string().uuid().optional() }),
    }),
    async (c) => c.json(await getPriceListsOverview(db, c.get('organizationId'), c.req.valid('query')))
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/inventory/price-lists/options', tag: 'Inventory', summary: 'Active Price Lists for tier selection' }),
    async (c) => c.json(await getPriceListOptions(db, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/price-lists/{id}', tag: 'Inventory',
      summary: 'Single wholesale price list summary with rate and customer counts', params: idParamSchema,
    }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'products', 'view');

      return c.json(await getPriceListById(db, c.get('organizationId'), c.req.valid('param').id));
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/price-lists/{id}/products', tag: 'Inventory',
      summary: 'Paged Products with custom rates from this Price List', params: idParamSchema,
      query: pageQuery.extend({ customOnly: z.enum(['0', '1']).optional() }),
    }),
    async (c) => c.json(await getPriceListProducts(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('query')))
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/price-lists/{id}/customers', tag: 'Inventory',
      summary: 'Paged Customers with their assignment to this Price List', params: idParamSchema,
      query: pageQuery.extend({ assignedOnly: z.enum(['0', '1']).optional() }),
    }),
    async (c) => c.json(await getPriceListCustomers(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('query')))
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/inventory/price-lists', tag: 'Inventory', summary: 'Created price list', status: 201, body: createPriceListSchema }),
    async (c) => {
      const created = await createPriceList(db, {
        ...c.req.valid('json'), organizationId: c.get('organizationId'), actorId: c.get('actorId'),
      });

      return c.json({ ok: true, priceList: created }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/inventory/price-lists/{id}', tag: 'Inventory', summary: 'Updated price list metadata, default flag, or status',
      params: idParamSchema, body: updatePriceListSchema,
    }),
    async (c) => {
      const priceList = await updatePriceList(db, {
        ...c.req.valid('json'), organizationId: c.get('organizationId'), priceListId: c.req.valid('param').id, actorId: c.get('actorId'),
      });

      return c.json({ ok: true, priceList });
    }
  );

  router.openapi(
    apiRoute({
      method: 'delete', path: '/api/inventory/price-lists/{id}/rates/{productId}', tag: 'Inventory',
      summary: 'Removed single custom SKU rate from price list', params: rateParam,
    }),
    async (c) => {
      const { id, productId } = c.req.valid('param');
      const data = await removePriceListRate(db, { organizationId: c.get('organizationId'), priceListId: id, productId, actorId: c.get('actorId') });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'put', path: '/api/inventory/price-lists/{id}/rates', tag: 'Inventory', summary: 'Updated price list product rates',
      params: idParamSchema, body: upsertPriceListRatesSchema,
    }),
    async (c) => {
      const data = await upsertPriceListRates(db, {
        organizationId: c.get('organizationId'), priceListId: c.req.valid('param').id, items: c.req.valid('json').items, actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'put', path: '/api/inventory/price-lists/{id}/customers', tag: 'Inventory', summary: 'Updated price list customer assignments',
      params: idParamSchema, body: assignPriceListCustomersSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const data = await assignPriceListCustomers(db, {
        organizationId: c.get('organizationId'), priceListId: c.req.valid('param').id,
        customerIds: body.customerIds, scopeCustomerIds: body.scopeCustomerIds, actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/inventory/price-lists/{id}/export.csv', tag: 'Inventory', summary: 'Export price list rates as formula-safe CSV',
      params: idParamSchema,
    }),
    async (c) => {
      const pl = await getPriceListExport(db, c.get('organizationId'), c.req.valid('param').id);
      const csv = serializeSafeCsv(
        [
          { key: 'code', label: 'Code', type: 'string' },
          { key: 'name', label: 'Product', type: 'string' },
          { key: 'basePrice', label: 'Base Price', type: 'number' },
          { key: 'customPrice', label: 'Custom Price', type: 'number' },
          { key: 'overrideDiscounts', label: 'Override Discounts', type: 'string' },
        ],
        pl.items
      );
      const safeName = pl.name.replace(/[^a-zA-Z0-9_-]/g, '_');

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="price-list-${safeName}.csv"`,
        },
      });
    }
  );

  return router;
}
