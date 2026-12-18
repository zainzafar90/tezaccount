import { serve } from '@hono/node-server';
import { createDbWithPool } from '@tezaccount/db';
import { createApp } from './app.js';
import { loadApiConfig } from './config/env.js';
import { createAuth } from './infra/auth.js';
import { registerGracefulShutdown, type StoppableJobQueue } from './infra/graceful-shutdown.js';
import { createJobQueue } from './infra/jobs.js';
import { configureLogger, logError, logInfo, logWarn } from './infra/logger.js';
import { createReviewDatabaseProvider } from './infra/review-database.js';
import { registerRecurringWorker } from './modules/recurring/recurring.worker.js';
import { registerReconciliationWorker } from './modules/reconciliation/reconciliation.worker.js';
import { ensureDemoShopSeeded } from './modules/tenant/seed-demo-shop.js';

function registerProcessErrorHandlers(): void {
  process.on('unhandledRejection', (reason) => {
    logError('process.unhandled_rejection', 'Unhandled promise rejection; exiting process', reason);
    process.exit(1);
  });

  process.on('uncaughtException', (err) => {
    logError('process.uncaught_exception', 'Uncaught exception; exiting process', err);
    process.exit(1);
  });
}

async function startServer() {
  const config = loadApiConfig();

  configureLogger({ env: config.nodeEnv, silent: config.nodeEnv === 'test', revision: config.releaseSha });
  registerProcessErrorHandlers();

  const { db: appDb, pool: appPool } = createDbWithPool(config.databaseUrl, {
    max: 20,
    onError: (err) => logWarn('db.app_pool_error', 'Idle app database connection lost', undefined, err),
  });
  const { db: adminDb, pool: adminPool } = createDbWithPool(config.databaseAdminUrl, {
    max: 12,
    onError: (err) => logWarn('db.admin_pool_error', 'Idle admin database connection lost', undefined, err),
  });
  const getReviewDb = createReviewDatabaseProvider(config.databaseUrl);
  const auth = createAuth({
    databaseUrl: config.databaseAuthUrl,
    secret: config.betterAuthSecret,
    baseUrl: config.betterAuthUrl,
    trustedOrigins: config.corsOrigins,
    isProduction: config.nodeEnv === 'production',
  });

  let devFallbackSession:
    | {
        organizationId: string;
        actorId: string;
        actorRole: 'owner';
        canOverrideWarranty: true;
        isOrgAdmin: true;
      }
    | undefined;

  if (config.seedDemoShop || config.allowDevSessionFallback) {
    const { orgId, ownerUserId } = await ensureDemoShopSeeded(adminDb, appDb);

    if (config.allowDevSessionFallback) {
      devFallbackSession = {
        organizationId: orgId,
        actorId: ownerUserId,
        actorRole: 'owner',
        canOverrideWarranty: true,
        isOrgAdmin: true,
      };
    }
  }

  const app = createApp({
    db: appDb,
    getReviewDb,
    adminDb,
    nodeEnv: config.nodeEnv,
    releaseSha: config.releaseSha,
    corsOrigins: config.corsOrigins,
    auth,
    devFallbackSession,
    serveWebDist: config.serveWebDist,
  });

  const jobQueuePromise: Promise<StoppableJobQueue | null> = createJobQueue(config.databaseAdminUrl)
    .then(async (boss) => {
      await Promise.all([
        registerRecurringWorker(boss, adminDb, appDb),
        registerReconciliationWorker(boss, adminDb, appDb),
      ]);
      logInfo('worker.ready', 'Recurring and reconciliation jobs registered');

      return boss;
    })
    .catch((err) => {
      logWarn('worker.bootstrap_warning', 'Background worker registration failed', undefined, err);

      return null;
    });

  const server = serve(
    {
      fetch: app.fetch,
      port: config.port,
      ...(config.host ? { hostname: config.host } : {}),
    },
    () => {
      const bindHost = config.host ?? '127.0.0.1';

      logInfo('api.started', `TezAccount API listening on http://${bindHost}:${config.port} (OpenAPI /docs)`, {
        host: config.host ?? '0.0.0.0',
        port: config.port,
      });
    },
  );

  registerGracefulShutdown({
    server,
    jobQueuePromise,
    cleanups: [
      { name: 'app-db-pool', close: () => appPool.end() },
      { name: 'admin-db-pool', close: () => adminPool.end() },
      { name: 'auth-db-pool', close: async () => auth.close?.() },
      { name: 'review-db-pools', close: async () => getReviewDb.close?.() },
    ],
  });
}

startServer().catch((err) => {
  logError('api.boot_failed', 'Failed to start TezAccount API', err);
  process.exit(1);
});
