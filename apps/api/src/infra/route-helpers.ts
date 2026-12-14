import { createRoute, z, type RouteConfig } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { ApiEnv } from './tenant-context.js';

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
type SuccessStatus = 200 | 201;
type Responses = RouteConfig['responses'];
type RequestConfig = NonNullable<RouteConfig['request']>;
type JsonBody<B, Req extends boolean | undefined> = B extends z.ZodType
  ? Req extends true
    ? { required: true; content: { 'application/json': { schema: B } } }
    : { content: { 'application/json': { schema: B } } }
  : undefined;
type ResolvedResponses<R, S extends SuccessStatus> = R extends Responses ? R : Record<S, { description: string }>;

export interface ApiRouteOptions<
  M extends HttpMethod,
  P extends string,
  Pa,
  Q,
  B,
  R,
  S extends SuccessStatus,
  Req extends boolean | undefined = undefined,
> {
  method: M;
  path: P;
  tag: string;
  summary: string;
  status?: S;
  params?: Pa;
  query?: Q;
  body?: B;
  bodyRequired?: Req;
  responses?: R;
}

export const idParamSchema = z.object({ id: z.string().uuid() });

export function apiRoute<
  M extends HttpMethod,
  P extends string,
  Pa extends RequestConfig['params'] = undefined,
  Q extends RequestConfig['query'] = undefined,
  B extends z.ZodType | undefined = undefined,
  R extends Responses | undefined = undefined,
  S extends SuccessStatus = 200,
  Req extends boolean | undefined = undefined,
>(options: ApiRouteOptions<M, P, Pa, Q, B, R, S, Req>) {
  const status = options.status ?? 200;
  const body = options.body
    ? { ...(options.bodyRequired ? { required: true as const } : {}), content: { 'application/json': { schema: options.body } } }
    : undefined;
  const responses = options.responses ?? { [status]: { description: options.summary } };

  return createRoute({
    method: options.method,
    path: options.path,
    tags: [options.tag],
    summary: options.summary,
    request: {
      params: options.params as Pa,
      query: options.query as Q,
      body: body as JsonBody<B, Req>,
    },
    responses: responses as ResolvedResponses<R, S>,
  });
}

export function actorOf(c: Context<ApiEnv>) {
  return {
    actorId: c.get('actorId'),
    actorRole: c.get('actorRole'),
    isOrgAdmin: c.get('isOrgAdmin'),
    hideCostAndMargin: c.get('hideCostAndMargin'),
    permissions: c.get('permissions'),
  };
}

export function writeActorOf(c: Context<ApiEnv>) {
  return {
    organizationId: c.get('organizationId'),
    actorId: c.get('actorId'),
    idempotencyKey: c.req.header('Idempotency-Key'),
  };
}
