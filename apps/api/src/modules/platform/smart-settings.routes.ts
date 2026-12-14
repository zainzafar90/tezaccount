import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { updateOrganizationProfileSchema, updateSmartSettingsSchema } from '@tezaccount/shared';
import { ForbiddenError } from '../../infra/errors.js';
import { requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { getOrganizationProfile, updateOrganizationProfile } from './organization-profile.service.js';
import {
  getOrgSmartSettings,
  toggleFavouriteReport,
  updateOrgSmartSettings,
} from './smart-settings.service.js';
import { apiRoute } from '../../infra/route-helpers.js';

const toggleFavBody = z.object({ reportKey: z.string().min(2).max(160) });

export function createSmartSettingsRoutes(db: TezAccountDb, adminDb: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.put('/api/settings/smart', requireRoles('owner', 'manager'));
  router.patch('/api/settings/organization', requireRoles('owner', 'manager'));
  router.post('/api/settings/smart/favourites/toggle', requireRoles('owner', 'manager', 'clerk'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/settings/organization', tag: 'Platform & SaaS', summary: 'Organization legal profile, letterhead, and FBR fiscal mode' }),
    async (c) => c.json(await getOrganizationProfile(adminDb, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/settings/organization', tag: 'Platform & SaaS', summary: 'Updated organization profile and FBR fiscal mode',
      body: updateOrganizationProfileSchema, bodyRequired: true,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const demo = c.get('isolatedDemo');

      if (demo && ((body.fiscalMode && body.fiscalMode !== 'off') || body.fbrPosId)) {
        throw new ForbiddenError('Fiscal settings are locked in this demo');
      }

      const data = await updateOrganizationProfile(adminDb, db, {
        ...body,
        ...(demo && { fiscalMode: undefined, fbrPosId: undefined }),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/settings/smart', tag: 'Platform & SaaS', summary: 'Organization smart feature toggles, preferences, and favourite reports' }),
    async (c) => c.json(await getOrgSmartSettings(db, c.get('organizationId')))
  );

  router.openapi(
    apiRoute({
      method: 'put', path: '/api/settings/smart', tag: 'Platform & SaaS', summary: 'Updated organization smart settings',
      body: updateSmartSettingsSchema,
      responses: {
        200: { description: 'Updated organization smart settings' },
        409: { description: 'The saved templates have changed since editing began' },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const settings = await updateOrgSmartSettings(db, {
        ...body,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
        actorRole: c.get('actorRole'),
        isOrgAdmin: c.get('isOrgAdmin'),
      });

      return c.json({ ok: true, settings });
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/settings/smart/favourites/toggle', tag: 'Platform & SaaS', summary: 'Toggled favourite report star', body: toggleFavBody }),
    async (c) => {
      const { reportKey } = c.req.valid('json');
      const data = await toggleFavouriteReport(db, {
        organizationId: c.get('organizationId'),
        reportKey,
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  return router;
}
