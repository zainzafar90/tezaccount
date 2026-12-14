import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { TezAccountDb } from '@tezaccount/db';
import {
  messageBillingSchema, messageChannels, saveMessageTermsSchema, saveMessagingPreferencesSchema,
} from '@tezaccount/shared';
import { loadApiConfig } from '../../config/env.js';
import { ForbiddenError } from '../../infra/errors.js';
import { requireOrgAdmin, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { getMessageCenter, messageHistory } from './message-center.query.js';
import { saveMessagePreferences, saveMessageTerms } from './message-center.service.js';
import { postBillingEntry } from './message-credit.service.js';
import { verifyBillingAdminToken } from './saas-plans.service.js';
import { apiRoute, writeActorOf } from '../../infra/route-helpers.js';

const query = z.strictObject({
  channel: z.enum(messageChannels),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
const path = '/api/platform/messaging';

function canManagePackages(c: Context<ApiEnv>) {
  return verifyBillingAdminToken(c.req.header('X-Billing-Admin-Token'), loadApiConfig().billingAdminSecret);
}

function actor(c: Context<ApiEnv>, billing = false) {
  if (billing && !canManagePackages(c)) {
    throw new ForbiddenError('Verified billing administration required');
  }

  return writeActorOf(c);
}

export function createMessageCenterRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.use('/api/platform/messaging/*', requireRoles('owner'), requireOrgAdmin());
  router.get(path, requireRoles('owner'), requireOrgAdmin());

  router.openapi(apiRoute({ method: 'get', path, tag: 'Platform & SaaS', summary: 'Messaging preferences and credits' }), async c => {
    c.header('Cache-Control', 'no-store');

    return c.json(await getMessageCenter(db, c.get('organizationId'), canManagePackages(c)));
  });

  router.openapi(apiRoute({ method: 'get', path: '/api/platform/messaging/history', tag: 'Platform & SaaS', summary: 'Confirmed message credit activity', query }), async c => {
    const { channel, offset } = c.req.valid('query');

    c.header('Cache-Control', 'no-store');

    return c.json(await messageHistory(db, c.get('organizationId'), channel, offset));
  });

  router.openapi(apiRoute({
    method: 'post', path: '/api/platform/messaging/preferences', tag: 'Platform & SaaS', summary: 'Saved preferences',
    body: saveMessagingPreferencesSchema, bodyRequired: true,
  }), async c => c.json(await saveMessagePreferences(db, actor(c), c.req.valid('json'))));

  router.openapi(apiRoute({
    method: 'post', path: '/api/platform/messaging/terms', tag: 'Platform & SaaS', summary: 'Recorded package terms', body: saveMessageTermsSchema,
    bodyRequired: true,
  }), async c => c.json(await saveMessageTerms(db, actor(c, true), c.req.valid('json'))));

  router.openapi(apiRoute({
    method: 'post', path: '/api/platform/messaging/entries', tag: 'Platform & SaaS', summary: 'Reconciled external evidence',
    body: messageBillingSchema, bodyRequired: true,
  }), async c => c.json(await postBillingEntry(db, actor(c, true), c.req.valid('json'))));

  return router;
}
