import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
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

const tags = ['Platform & SaaS'];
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

  return { organizationId: c.get('organizationId'), actorId: c.get('actorId'), idempotencyKey: c.req.header('Idempotency-Key') };
}

export function createMessageCenterRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.use('/api/platform/messaging/*', requireRoles('owner'), requireOrgAdmin());
  router.get(path, requireRoles('owner'), requireOrgAdmin());

  router.openapi(createRoute({
    method: 'get', path, tags, responses: { 200: { description: 'Messaging preferences and credits' } },
  }), async c => {
    c.header('Cache-Control', 'no-store');

    return c.json(await getMessageCenter(db, c.get('organizationId'), canManagePackages(c)));
  });

  router.openapi(createRoute({
    method: 'get', path: '/api/platform/messaging/history', tags,
    request: { query }, responses: { 200: { description: 'Confirmed message credit activity' } },
  }), async c => {
    const { channel, offset } = c.req.valid('query');

    c.header('Cache-Control', 'no-store');

    return c.json(await messageHistory(db, c.get('organizationId'), channel, offset));
  });

  router.openapi(createRoute({
    method: 'post', path: '/api/platform/messaging/preferences', tags,
    request: { body: { required: true, content: { 'application/json': { schema: saveMessagingPreferencesSchema } } } },
    responses: { 200: { description: 'Saved preferences' } },
  }), async c => c.json(await saveMessagePreferences(db, actor(c), c.req.valid('json'))));

  router.openapi(createRoute({
    method: 'post', path: '/api/platform/messaging/terms', tags,
    request: { body: { required: true, content: { 'application/json': { schema: saveMessageTermsSchema } } } },
    responses: { 200: { description: 'Recorded package terms' } },
  }), async c => c.json(await saveMessageTerms(db, actor(c, true), c.req.valid('json'))));

  router.openapi(createRoute({
    method: 'post', path: '/api/platform/messaging/entries', tags,
    request: { body: { required: true, content: { 'application/json': { schema: messageBillingSchema } } } },
    responses: { 200: { description: 'Reconciled external evidence' } },
  }), async c => c.json(await postBillingEntry(db, actor(c, true), c.req.valid('json'))));

  return router;
}
