import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { createGracefulShutdown, type StoppableJobQueue } from '../infra/graceful-shutdown.js';

function createDeferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

describe('createGracefulShutdown', () => {
  it('drains in-flight HTTP requests before stopping job queue and closing DB pools', async () => {
    const requestEntered = createDeferred();
    const releaseResponse = createDeferred();
    const order: string[] = [];
    const app = new Hono();

    app.get('/slow', async (c) => {
      order.push('http:start');
      requestEntered.resolve();
      await releaseResponse.promise;
      order.push('http:responded');

      return c.json({ ok: true });
    });

    const listening = createDeferred();
    const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => {
      listening.resolve();
    });

    await listening.promise;
    const { port } = server.address() as AddressInfo;

    const boss: StoppableJobQueue = {
      stop: vi.fn(async () => {
        order.push('boss:stop');
      }),
    };
    const onExit = vi.fn();
    const shutdown = createGracefulShutdown({
      server,
      jobQueuePromise: Promise.resolve(boss),
      cleanups: [
        {
          name: 'app-pool',
          close: async () => {
            order.push('pool:close');
          },
        },
      ],
      timeoutMs: 5_000,
      jobStopTimeoutMs: 2_000,
      onExit,
    });

    const responsePromise = fetch(`http://127.0.0.1:${port}/slow`);

    await requestEntered.promise;
    const drainPromise = shutdown('SIGTERM');
    const duplicatePromise = shutdown('SIGINT');

    expect(duplicatePromise).toBe(drainPromise);
    await new Promise((res) => setTimeout(res, 25));
    expect(order).toEqual(['http:start']);
    expect(onExit).not.toHaveBeenCalled();

    releaseResponse.resolve();
    const response = await responsePromise;

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    await drainPromise;

    expect(order).toEqual(['http:start', 'http:responded', 'boss:stop', 'pool:close']);
    expect(boss.stop).toHaveBeenCalledWith({ graceful: true, timeout: 2_000, wait: true, close: true });
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith(0);
  });

  it('stops a job queue that finishes bootstrapping during shutdown and closes all pools even if one fails', async () => {
    const bossReady = createDeferred<StoppableJobQueue | null>();
    const stopSpy = vi.fn(async () => undefined);
    const secondPoolClosed = vi.fn(async () => undefined);
    const onExit = vi.fn();
    const closeIdleConnections = vi.fn();
    const shutdown = createGracefulShutdown({
      server: {
        close: (cb) => cb?.(),
        closeIdleConnections,
      },
      jobQueuePromise: bossReady.promise,
      cleanups: [
        { name: 'broken-pool', close: async () => Promise.reject(new Error('pool closed')) },
        { name: 'healthy-pool', close: secondPoolClosed },
      ],
      timeoutMs: 5_000,
      onExit,
    });

    const drainPromise = shutdown('SIGTERM');

    bossReady.resolve({ stop: stopSpy });
    await drainPromise;

    expect(closeIdleConnections).toHaveBeenCalledTimes(1);
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(secondPoolClosed).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith(1);
  });

  it('forces exit code 1 if draining exceeds the hard timeout', async () => {
    const onExit = vi.fn();
    const releaseClose = createDeferred();
    const shutdown = createGracefulShutdown({
      server: {
        close: (cb) => {
          void releaseClose.promise.then(() => cb?.());
        },
      },
      cleanups: [],
      timeoutMs: 30,
      onExit,
    });

    const drainPromise = shutdown('SIGTERM');

    await new Promise((res) => setTimeout(res, 60));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith(1);

    releaseClose.resolve();
    await drainPromise;
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
