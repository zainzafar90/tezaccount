import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { createBudgetSchema, createProjectSchema, updateProjectStatusSchema } from '@tezaccount/shared';
import { requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { createBudget, createProject, updateProjectStatus } from './project-budget.service.js';
import { getProjectsBudgetsOverview } from './projects-budgets.query.js';
import { apiRoute, idParamSchema } from '../../infra/route-helpers.js';

export function createProjectsBudgetsRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/projects-budgets/*', requireRoles('owner', 'manager'));
  router.patch('/api/projects-budgets/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/projects-budgets/overview', tag: 'Projects & Budgets', summary: 'Projects P&L and fiscal budget variance reports' }),
    async (c) =>
      c.json(
        await getProjectsBudgetsOverview(db, c.get('organizationId'), {
          actorId: c.get('actorId'),
          actorRole: c.get('actorRole'),
          hideCostAndMargin: c.get('hideCostAndMargin'),
          permissions: c.get('permissions'),
        })
      )
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/projects-budgets/projects', tag: 'Projects & Budgets', summary: 'Created tracked project', status: 201,
      body: createProjectSchema,
    }),
    async (c) => {
      const res = await createProject(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/projects-budgets/projects/{id}/status', tag: 'Projects & Budgets', summary: 'Updated project lifecycle status',
      params: idParamSchema, body: updateProjectStatusSchema,
    }),
    async (c) => {
      const res = await updateProjectStatus(db, {
        ...c.req.valid('json'),
        projectId: c.req.valid('param').id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/projects-budgets/budgets', tag: 'Projects & Budgets', summary: 'Created fiscal or project budget', status: 201,
      body: createBudgetSchema,
    }),
    async (c) => {
      const res = await createBudget(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  return router;
}
