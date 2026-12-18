const PUBLIC_KHATA_RE = /^\/khata\/[^/]+/;
const UPDATE_THROTTLE_MS = 30 * 60 * 1000;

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

export function registerAppServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const { pathname, protocol, hostname } = window.location;

  if (!shouldRegisterServiceWorker(pathname, protocol, hostname, import.meta.env.PROD)) {
    return;
  }

  const register = () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((reg) => {
      let lastCheck = Date.now();

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck >= UPDATE_THROTTLE_MS) {
          lastCheck = Date.now();
          void reg.update().catch(() => undefined);
        }
      });
    }).catch(() => undefined);
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
