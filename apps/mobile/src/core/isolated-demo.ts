const UNSCOPED_PATH = /^\/api\/(auth|session|onboarding|public)(?:\/|$)/;

let isolatedDemo = false;

export function bindIsolatedDemo(demo: boolean): void {
  isolatedDemo = demo;
}

/* Server rejects demo writes without this marker */
export function demoHeaders(path: string, method: string): Record<string, string> {
  const pathname = path.split('?')[0] ?? path;

  if (!isolatedDemo || method === 'GET' || !pathname.startsWith('/api/') || UNSCOPED_PATH.test(pathname)) {
    return {};
  }

  return { 'X-TezAccount-Demo': '1' };
}
