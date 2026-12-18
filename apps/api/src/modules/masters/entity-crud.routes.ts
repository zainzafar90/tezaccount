import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createBranchSchema, createCategorySchema, createChequeBookSchema, splitFlatCategoriesSchema, updateBranchSchema,
  updateCategorySchema, updateEmployeeSchema, updateTaxRateSchema, updateWarehouseSchema,
} from '@tezaccount/shared';
import { requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { createCategory, updateCategory } from './category-crud.service.js';
import { applyFlatCategorySplits } from './category-split.service.js';
import {
  createBranch, createChequeBook, listBranches, listChequeBooks, updateBranch, updateEmployee, updateTaxRate, updateWarehouse,
} from './entity-crud.service.js';
import { listCategoryOptions } from './masters.query.js';
import { searchMastersEntity } from './masters-search.query.js';
import { syncMastersDelta } from './masters-sync.query.js';
import { actorOf, apiRoute, idParamSchema } from '../../infra/route-helpers.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mastersSearchQuery = z.object({
  type: z.enum(['products', 'customers', 'suppliers']), q: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(), offset: z.coerce.number().int().min(0).optional(),
  inStock: z.enum(['0', '1', 'true', 'false']).optional(), posSellable: z.enum(['0', '1', 'true', 'false']).optional(),
  inStockFirst: z.enum(['0', '1', 'true', 'false']).optional(),
  includeInactive: z.enum(['0', '1', 'true', 'false']).optional(),
  categoryId: z
    .string()
    .max(2200)
    .refine((val) => val.split(',').every((s) => UUID_RE.test(s.trim())), 'categoryId must be a comma-separated list of valid UUIDs')
    .optional(),
  ids: z
    .string()
    .max(2200)
    .refine(
      (val) => val.split(',').every((s) => UUID_RE.test(s.trim())),
      'ids must be a comma-separated list of valid UUIDs'
    )
    .optional(),
});
const mastersSyncQuery = z.object({
  type: z.enum(['products', 'customers', 'suppliers']),
  updatedAfter: z.string().max(64).optional(),
  cursorId: z.string().regex(UUID_RE, 'cursorId must be a valid UUID').optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export function createEntityCrudRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/masters/categories', requireRoles('owner', 'manager'));
  router.post('/api/masters/categories/*', requireRoles('owner', 'manager'));
  router.patch('/api/masters/categories/*', requireRoles('owner', 'manager'));
  router.post('/api/organization/branches', requireRoles('owner', 'manager'));
  router.patch('/api/organization/branches/*', requireRoles('owner', 'manager'));
  router.patch('/api/inventory/warehouses/*', requireRoles('owner', 'manager'));
  router.patch('/api/tax/rates/*', requireRoles('owner', 'manager'));
  router.post('/api/banking/cheque-books', requireRoles('owner', 'manager'));
  router.patch('/api/workforce/employees/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/masters/search', tag: 'Masters', summary: 'Trigram-indexed server search for products, customers, or suppliers',
      query: mastersSearchQuery,
    }),
    async (c) => {
      const q = c.req.valid('query');
      const ids = q.ids
        ? q.ids.split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)).slice(0, 50)
        : undefined;

      return c.json(
        await searchMastersEntity(
          db,
          c.get('organizationId'),
          {
            type: q.type, q: q.q, limit: q.limit, offset: q.offset, inStock: q.inStock === '1' || q.inStock === 'true',
            posSellable: q.posSellable === '1' || q.posSellable === 'true',
            inStockFirst: q.inStockFirst === '1' || q.inStockFirst === 'true',
            includeInactive: q.includeInactive === '1' || q.includeInactive === 'true',
            categoryIds: q.categoryId ? q.categoryId.split(',').map((s) => s.trim()).slice(0, 50) : undefined,
            ids: ids && ids.length > 0 ? ids : undefined,
          },
          actorOf(c)
        )
      );
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/masters/sync', tag: 'Masters', summary: 'Incremental delta sync for customers, suppliers, or products',
      query: mastersSyncQuery,
    }),
    async (c) => {
      const q = c.req.valid('query');

      return c.json(
        await syncMastersDelta(
          db,
          c.get('organizationId'),
          { type: q.type, updatedAfter: q.updatedAfter, cursorId: q.cursorId, limit: q.limit },
          actorOf(c)
        )
      );
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/masters/categories', tag: 'Masters', summary: 'Product category names and hierarchy for selection' }),
    async (c) => c.json(await listCategoryOptions(db, c.get('organizationId'), c.var))
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/masters/categories', tag: 'Masters', summary: 'Created product category', status: 201, body: createCategorySchema }),
    async (c) => c.json({ ok: true, ...(await createCategory(db, c.get('organizationId'), c.req.valid('json'))) }, 201)
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/masters/categories/{id}', tag: 'Masters', summary: 'Updated product category', params: idParamSchema,
      body: updateCategorySchema,
    }),
    async (c) => c.json({ ok: true, ...(await updateCategory(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('json'))) })
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/masters/categories/split-flat', tag: 'Masters',
      summary: 'Split selected flat Octal-style categories into parent-child hierarchy', body: splitFlatCategoriesSchema,
    }),
    async (c) => c.json({ ok: true, ...(await applyFlatCategorySplits(db, c.get('organizationId'), c.req.valid('json'))) })
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/organization/branches', tag: 'Organization', summary: 'List organization branches' }),
    async (c) => c.json(await listBranches(db, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/organization/branches', tag: 'Organization', summary: 'Created organization branch', status: 201, body: createBranchSchema }),
    async (c) => c.json({ ok: true, ...(await createBranch(db, c.get('organizationId'), c.req.valid('json'))) }, 201)
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/organization/branches/{id}', tag: 'Organization', summary: 'Updated organization branch', params: idParamSchema,
      body: updateBranchSchema,
    }),
    async (c) => c.json({ ok: true, ...(await updateBranch(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('json'))) })
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/inventory/warehouses/{id}', tag: 'Inventory & Warehouses', summary: 'Updated warehouse', params: idParamSchema,
      body: updateWarehouseSchema,
    }),
    async (c) => c.json({ ok: true, ...(await updateWarehouse(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('json'))) })
  );

  router.openapi(
    apiRoute({ method: 'patch', path: '/api/tax/rates/{id}', tag: 'Tax & IRIS', summary: 'Updated tax rate', params: idParamSchema, body: updateTaxRateSchema }),
    async (c) => c.json({ ok: true, ...(await updateTaxRate(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('json'))) })
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/banking/cheque-books', tag: 'Banking & PDC', summary: 'List bank cheque books' }),
    async (c) => c.json(await listChequeBooks(db, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/banking/cheque-books', tag: 'Banking & PDC', summary: 'Created bank cheque book', status: 201, body: createChequeBookSchema }),
    async (c) => c.json({ ok: true, ...(await createChequeBook(db, c.get('organizationId'), c.req.valid('json'))) }, 201)
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/workforce/employees/{id}', tag: 'Workforce & Commissions', summary: 'Updated salesperson / employee',
      params: idParamSchema, body: updateEmployeeSchema,
    }),
    async (c) => c.json({ ok: true, ...(await updateEmployee(db, c.get('organizationId'), c.req.valid('param').id, c.req.valid('json'))) })
  );

  return router;
}
