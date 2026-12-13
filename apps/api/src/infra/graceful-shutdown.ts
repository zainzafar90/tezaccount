import { logError, logInfo, logWarn } from './logger.js';

export interface DrainableServer {
  close: (callback?: (err?: Error) => void) => unknown;
  closeIdleConnections?: () => void;
}

export interface StoppableJobQueue {
  stop: (options?: { close?: boolean; graceful?: boolean; timeout?: number; wait?: boolean }) => Promise<void>;
}

export interface ShutdownStep {
  name: string;
  close: () => Promise<void>;
}

export interface GracefulShutdownOptions {
  server: DrainableServer;
  jobQueuePromise?: Promise<StoppableJobQueue | null>;
  cleanups: ShutdownStep[];
  timeoutMs?: number;
  jobStopTimeoutMs?: number;
  onExit?: (code: number) => void;
}

const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_JOB_STOP_TIMEOUT_MS = 10_000;

function closeHttpServer(server: DrainableServer): Promise<void> {
  return new Promise((resolve, reject) => {
    /* Sweep newly idle keep-alive sockets after requests finish */
    const sweep = setInterval(() => {
      server.closeIdleConnections?.();
    }, 50);

    sweep.unref?.();

    server.close((err) => {
      clearInterval(sweep);

      if (err) {
        reject(err);

        return;
      }

      resolve();
    });
    server.closeIdleConnections?.();
  });
}

export function createGracefulShutdown(options: GracefulShutdownOptions): (signal: string) => Promise<void> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const jobStopTimeoutMs = options.jobStopTimeoutMs ?? DEFAULT_JOB_STOP_TIMEOUT_MS;
  const onExit = options.onExit ?? ((code: number) => process.exit(code));
  let shutdownPromise: Promise<void> | null = null;

  return function handleShutdown(signal: string): Promise<void> {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      let timedOut = false;
      let exitCode = 0;

      logInfo('api.shutdown_started', `Received ${signal}; draining active HTTP requests and workers`, { signal });

      const deadline = setTimeout(() => {
        timedOut = true;
        logError('api.shutdown_timeout', `Graceful shutdown exceeded ${timeoutMs}ms; forcing exit`, undefined, {
          signal,
          timeoutMs,
        });
        onExit(1);
      }, timeoutMs);

      deadline.unref?.();

      try {
        try {
          await closeHttpServer(options.server);
        } catch (err) {
          exitCode = 1;
          logWarn('api.shutdown_http_error', 'HTTP server close reported an error', undefined, err);
        }

        if (options.jobQueuePromise) {
          try {
            const boss = await options.jobQueuePromise;

            if (boss) {
              await boss.stop({ graceful: true, timeout: jobStopTimeoutMs, wait: true, close: true });
            }
          } catch (err) {
            exitCode = 1;
            logWarn('api.shutdown_worker_error', 'Job queue stop reported an error', undefined, err);
          }
        }

        const results = await Promise.allSettled(options.cleanups.map((step) => step.close()));

        results.forEach((result, idx) => {
          if (result.status === 'rejected') {
            exitCode = 1;
            logWarn('api.shutdown_cleanup_error', `Cleanup step ${options.cleanups[idx]?.name ?? 'unknown'} failed`, undefined, result.reason);
          }
        });
      } finally {
        clearTimeout(deadline);
      }

      if (!timedOut) {
        logInfo('api.shutdown_complete', 'Graceful shutdown complete', { signal, exitCode });
        onExit(exitCode);
      }
    })();

    return shutdownPromise;
  };
}

export function registerGracefulShutdown(options: GracefulShutdownOptions): () => void {
  const shutdown = createGracefulShutdown(options);
  const onSigterm = () => {
    void shutdown('SIGTERM');
  };
  const onSigint = () => {
    void shutdown('SIGINT');
  };

  process.on('SIGTERM', onSigterm);
  process.on('SIGINT', onSigint);

  return () => {
    process.off('SIGTERM', onSigterm);
    process.off('SIGINT', onSigint);
  };
}
