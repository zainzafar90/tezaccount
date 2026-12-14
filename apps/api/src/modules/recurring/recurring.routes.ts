import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createRecurringTemplateSchema,
  executeRecurringSchema,
  updateRecurringStatusSchema,
} from '@tezaccount/shared';
import { hasActorPermission, requireAnyPermission, requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { executeRecurringTemplate, runDueRecurringForOrg } from './recurring-executor.service.js';
import { createRecurringTemplate, updateRecurringTemplateStatus } from './recurring-template.service.js';
import { getRecurringHistory } from './recurring-history.query.js';
import { getRecurringOverview } from './recurring.query.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createRecurringRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get('/api/recurring/overview', requireAnyPermission(['recurring_templates', 'missed_recurrence'], 'view'));
  router.get('/api/recurring/history', requirePermission('missed_recurrence', 'view'));
  router.post('/api/recurring/*', requireRoles('owner', 'manager'));
  router.patch('/api/recurring/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/recurring/overview', tag: 'Recurring Transactions',
      summary: 'Recurring templates, missed recurrence queue, and execution history',
    }),
    async (c) => c.json(await getRecurringOverview(db, c.get('organizationId'), {
      templates: hasActorPermission(c.var, 'recurring_templates', 'view'),
      missed: hasActorPermission(c.var, 'missed_recurrence', 'view'),
    }))
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/recurring/history', tag: 'Recurring Transactions', summary: 'Execution records in this Organization',
      query: z.object({
        limit: z.coerce.number().int().min(1).max(100).default(25),
        offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
        q: z.string().trim().max(160).optional(),
        status: z.enum(['posted', 'draft_created']).optional(),
      }).strict(),
    }),
    async c => c.json(await getRecurringHistory(db, c.get('organizationId'), c.req.valid('query')))
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/recurring/templates', tag: 'Recurring Transactions', summary: 'Created recurring voucher template', status: 201,
      body: createRecurringTemplateSchema,
    }),
    async (c) => {
      const res = await createRecurringTemplate(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/recurring/templates/{id}/execute', tag: 'Recurring Transactions',
      summary: 'Executed recurring template for scheduled date', status: 201, params: idParamSchema, body: executeRecurringSchema,
    }),
    async (c) => {
      const res = await executeRecurringTemplate(db, { ...writeActorOf(c), templateId: c.req.valid('param').id, scheduledDate: c.req.valid('json').scheduledDate });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/recurring/run-due', tag: 'Recurring Transactions',
      summary: 'Executed all due and missed recurring templates for org', body: executeRecurringSchema,
    }),
    async (c) => {
      const res = await runDueRecurringForOrg(db, c.get('organizationId'), c.req.valid('json').asOfDate, c.get('actorId'));

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/recurring/templates/{id}/status', tag: 'Recurring Transactions', summary: 'Updated recurring template status',
      params: idParamSchema, body: updateRecurringStatusSchema,
    }),
    async (c) => {
      const res = await updateRecurringTemplateStatus(db, {
        ...c.req.valid('json'),
        templateId: c.req.valid('param').id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  return router;
}
