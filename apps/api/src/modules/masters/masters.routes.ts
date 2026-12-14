import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createBusinessUnitSchema, createCustomerSchema, createProductSchema, createSupplierSchema,
  updateBusinessUnitSchema, updateCustomerSchema, updateProductSchema, updateSupplierSchema,
} from '@tezaccount/shared';
import { parseListPageQuery } from '../../infra/pagination.helper.js';
import { canActorViewPublicKhata, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { createBusinessUnit, updateBusinessUnit } from './business-unit-masters.service.js';
import { createCustomer, updateCustomer } from './customer-masters.service.js';
import { createMasterCardRoutes } from './master-card.routes.js';
import { getMastersOverview } from './masters.query.js';
import { createBrandRoutes } from './product-brands.routes.js';
import { createProduct, updateProduct } from './product-masters.service.js';
import { createSupplier, updateSupplier } from './supplier-masters.service.js';
import { actorOf, apiRoute, idParamSchema } from '../../infra/route-helpers.js';

export function createMastersRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.route('/', createMasterCardRoutes(db));
  router.post('/api/masters/*', requireRoles('owner', 'manager'));
  router.patch('/api/masters/*', requireRoles('owner', 'manager'));
  router.route('/', createBrandRoutes(db));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/masters', tag: 'Masters', summary: 'Customers, suppliers, products, business units, banks, and UOMs' }),
    async (c) => {
      const page = parseListPageQuery(c.req.query());

      return c.json(
        await getMastersOverview(db, c.get('organizationId'), actorOf(c), page.isActive ? page : undefined)
      );
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/customers', tag: 'Masters', summary: 'Created customer', body: createCustomerSchema,
      responses: { 201: { description: 'Created customer' }, 400: { description: 'Validation error' } },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const hidePortalToken = !canActorViewPublicKhata({ actorRole: c.get('actorRole'), isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') });
      const { customer, replayed } = await createCustomer(db, {
        ...body,
        organizationId: c.get('organizationId'),
        idempotencyKey: c.req.header('Idempotency-Key'),
        hidePortalToken,
      });

      return c.json({ ok: true, customer, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/masters/customers/{id}', tag: 'Masters', summary: 'Updated customer', params: idParamSchema,
      body: updateCustomerSchema, responses: { 200: { description: 'Updated customer' }, 404: { description: 'Not found' } },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const hidePortalToken = !canActorViewPublicKhata({ actorRole: c.get('actorRole'), isOrgAdmin: c.get('isOrgAdmin'), permissions: c.get('permissions') });
      const customer = await updateCustomer(db, {
        ...body,
        organizationId: c.get('organizationId'),
        customerId: id,
        hidePortalToken,
      });

      return c.json({ ok: true, customer });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/suppliers', tag: 'Masters', summary: 'Created supplier', body: createSupplierSchema,
      responses: { 201: { description: 'Created supplier' }, 400: { description: 'Validation error' } },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { supplier, replayed } = await createSupplier(db, {
        ...body,
        organizationId: c.get('organizationId'),
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, supplier, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/masters/suppliers/{id}', tag: 'Masters', summary: 'Updated supplier', params: idParamSchema,
      body: updateSupplierSchema, responses: { 200: { description: 'Updated supplier' }, 404: { description: 'Not found' } },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const supplier = await updateSupplier(db, {
        ...body,
        organizationId: c.get('organizationId'),
        supplierId: id,
      });

      return c.json({ ok: true, supplier });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/products', tag: 'Masters', summary: 'Created product', body: createProductSchema,
      responses: { 201: { description: 'Created product' }, 400: { description: 'Validation error' } },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { product, replayed } = await createProduct(db, {
        ...body,
        organizationId: c.get('organizationId'),
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, product, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/masters/products/{id}', tag: 'Masters', summary: 'Updated product', params: idParamSchema,
      body: updateProductSchema, responses: { 200: { description: 'Updated product' }, 404: { description: 'Not found' } },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const product = await updateProduct(db, {
        ...body,
        organizationId: c.get('organizationId'),
        productId: id,
      });

      return c.json({ ok: true, product });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/business-units', tag: 'Masters', summary: 'Created business unit', body: createBusinessUnitSchema,
      responses: { 201: { description: 'Created business unit' }, 400: { description: 'Validation error' } },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { businessUnit, replayed } = await createBusinessUnit(db, {
        ...body,
        organizationId: c.get('organizationId'),
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, businessUnit, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/masters/business-units/{id}', tag: 'Masters', summary: 'Updated business unit', params: idParamSchema,
      body: updateBusinessUnitSchema, responses: { 200: { description: 'Updated business unit' }, 404: { description: 'Not found' } },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const businessUnit = await updateBusinessUnit(db, {
        ...body,
        organizationId: c.get('organizationId'),
        unitId: id,
      });

      return c.json({ ok: true, businessUnit });
    }
  );

  return router;
}
