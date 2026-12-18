FROM node:22-alpine AS base
ENV COREPACK_HOME=/usr/local/share/corepack
RUN mkdir -p "${COREPACK_HOME}" && corepack enable && corepack prepare pnpm@10.0.0 --activate && chmod -R a+rX "${COREPACK_HOME}"
WORKDIR /app

FROM base AS builder
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY ops/patches ./ops/patches
COPY packages/shared/package.json ./packages/shared/
COPY packages/accounting-core/package.json ./packages/accounting-core/
COPY packages/db/package.json ./packages/db/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile --filter @tezaccount/web... --filter @tezaccount/api...

COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web ./apps/web
COPY ops ./ops

ARG RAILWAY_GIT_COMMIT_SHA
RUN if [ ! -s ops/REVISION ]; then printf '%s' "${RAILWAY_GIT_COMMIT_SHA:-}" > ops/REVISION; fi && \
    VITE_RELEASE_SHA="$(cat ops/REVISION)" pnpm --filter @tezaccount/web build && \
    pnpm --filter @tezaccount/api... build

FROM base AS api-deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY ops/patches ./ops/patches
COPY packages/shared/package.json ./packages/shared/
COPY packages/accounting-core/package.json ./packages/accounting-core/
COPY packages/db/package.json ./packages/db/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile --prod --filter @tezaccount/api...

COPY packages ./packages

FROM node:22-alpine AS runner
RUN apk add --no-cache postgresql18-client
WORKDIR /app

COPY --from=api-deps --chown=node:node /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml /app/tsconfig.base.json ./
COPY --from=api-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=api-deps --chown=node:node /app/packages ./packages
COPY --from=api-deps --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=api-deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=node:node /app/apps/api/assets ./apps/api/assets
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/web/dist ./apps/web/dist
COPY --from=builder --chown=node:node /app/ops/railway-start.sh ./ops/railway-start.sh
COPY --from=builder --chown=node:node /app/ops/review-database-urls.mjs ./ops/review-database-urls.mjs
COPY --from=builder --chown=node:node /app/ops/REVISION ./ops/REVISION
RUN chmod +x ./ops/railway-start.sh

ENV NODE_ENV=production
USER node
EXPOSE 4001

CMD ["/bin/sh", "ops/railway-start.sh"]
