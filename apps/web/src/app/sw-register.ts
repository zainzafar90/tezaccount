const PUBLIC_KHATA_RE = /^\/khata\/[^/]+/;
const UPDATE_THROTTLE_MS = 30 * 60 * 1000;

export interface ServiceWorkerLike {
  state: string;
  addEventListener: (type: 'statechange', listener: () => void) => void;
}

export interface ServiceWorkerRegistrationLike {
  installing: ServiceWorkerLike | null;
  addEventListener: (type: 'updatefound', listener: () => void) => void;
  update: () => Promise<unknown>;
}

type UpdateListener = (version: number) => void;

const updateListeners = new Set<UpdateListener>();

let updateVersion = 0;
let swRegistered = false;

function emitAppUpdateReady(): void {
  updateVersion += 1;

  for (const listener of updateListeners) {
    listener(updateVersion);
  }
}

export function subscribeAppUpdateReady(listener: UpdateListener): () => void {
  updateListeners.add(listener);

  if (updateVersion > 0) {
    listener(updateVersion);
  }

  return () => {
    updateListeners.delete(listener);
  };
}

export function shouldRegisterServiceWorker(
  pathname: string,
  protocol: string,
  hostname: string,
  isProd: boolean
): boolean {
  if (!isProd) {
    return false;
  }

  if (PUBLIC_KHATA_RE.test(pathname)) {
    return false;
  }

  return protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
}

export function attachServiceWorkerUpdateWatcher(
  reg: ServiceWorkerRegistrationLike,
  hasController: () => boolean,
  onUpdateReady: () => void
): void {
  const notified = new WeakSet<ServiceWorkerLike>();

  const notifyIfInstalled = (worker: ServiceWorkerLike) => {
    if (worker.state !== 'installed' || !hasController() || notified.has(worker)) {
      return;
    }

    notified.add(worker);
    onUpdateReady();
  };

  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;

    if (!worker) {
      return;
    }

    if (worker.state === 'installed') {
      notifyIfInstalled(worker);

      return;
    }

    worker.addEventListener('statechange', () => {
      notifyIfInstalled(worker);
    });
  });
}

export function registerAppServiceWorker(): void {
  if (swRegistered || typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const { pathname, protocol, hostname } = window.location;

  if (!shouldRegisterServiceWorker(pathname, protocol, hostname, import.meta.env.PROD)) {
    return;
  }

  swRegistered = true;

  const register = () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((reg) => {
      attachServiceWorkerUpdateWatcher(reg, () => Boolean(navigator.serviceWorker.controller), emitAppUpdateReady);

      let lastCheck = Date.now();

      const checkForUpdate = () => {
        if (document.visibilityState !== 'visible' || navigator.onLine === false) {
          return;
        }

        if (Date.now() - lastCheck < UPDATE_THROTTLE_MS) {
          return;
        }

        lastCheck = Date.now();
        void reg.update().catch(() => undefined);
      };

      document.addEventListener('visibilitychange', checkForUpdate);
      window.setInterval(checkForUpdate, UPDATE_THROTTLE_MS);
    }).catch(() => undefined);
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
