import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { reviewCommand, reviewParams } from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { documentReview } from './document-review.query.js';
import { decideDocument } from './document-review.service.js';
import { apiRoute } from '../../infra/route-helpers.js';

export function createDocumentReviewRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();
  const path = '/api/document-reviews/{type}/{id}';

  router.openapi(apiRoute({ method: 'get', path, tag: 'Orders', summary: 'Original document awaiting review or decision', params: reviewParams }), async c => c.json(await documentReview(db, c.var, c.req.valid('param'))));
  router.openapi(apiRoute({
    method: 'post', path, tag: 'Orders', summary: 'Record a review decision or Customer acceptance', params: reviewParams, body: reviewCommand,
    bodyRequired: true,
  }), async c => {
    const key = c.req.header('Idempotency-Key')?.trim();

    if (!key || key.length > 120) {
      throw new DomainError('Supply a valid Idempotency-Key', 400, 'INVALID_REVIEW_KEY');
    }

    return c.json(await decideDocument(db, c.var, c.req.valid('param'), c.req.valid('json'), key));
  });

  return router;
}
