import { describe, expect, it } from 'vitest';
import { createDb } from '@tezaccount/db';
import { createApp } from '../app.js';

const ADMIN_URL = process.env.DATABASE_ADMIN_URL ?? 'postgresql://tezaccount_admin@127.0.0.1:5435/tezaccount';
const APP_URL = process.env.DATABASE_URL ?? 'postgresql://tezaccount_app:tezaccount_app_dev@127.0.0.1:5435/tezaccount';
const AUTH_URL = process.env.DATABASE_AUTH_URL ?? 'postgresql://tezaccount_auth:tezaccount_auth_dev@127.0.0.1:5435/tezaccount';

describe.skipIf(!process.env.RUN_PG_TESTS)('Mobile bearer sessions', () => {
  const app = createApp({
    db: createDb(APP_URL),
    adminDb: createDb(ADMIN_URL),
    authConfig: {
      databaseUrl: AUTH_URL,
      secret: 'test-secret-for-mobile-bearer-sessions-32chars',
      baseUrl: 'http://127.0.0.1:4001',
    },
  });

  it('authenticates native clients by bearer token while cookie mutations still need an Origin', async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const credentials = JSON.stringify({ email: `mobile-${suffix}@tezaccount.pk`, password: 'StrongPassword123!' });

    const signUp = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...JSON.parse(credentials), name: 'Mobile Merchant' }),
    });
    expect(signUp.status, await signUp.clone().text()).toBe(200);

    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: credentials,
    });
    expect(signIn.status).toBe(200);
    const token = signIn.headers.get('set-auth-token') ?? '';
    const cookie = signIn.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect(token.length).toBeGreaterThan(10);

    const bearerHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const session = await app.request('/api/session', { headers: bearerHeaders });
    expect(session.status).toBe(200);
    expect(((await session.json()) as { authenticated: boolean }).authenticated).toBe(true);

    const onboard = await app.request('/api/onboarding/organization', {
      method: 'POST',
      headers: bearerHeaders,
      body: JSON.stringify({ name: `Mobile Shop ${suffix}`, businessUnitLabel: 'Division' }),
    });
    expect(onboard.status, await onboard.clone().text()).toBe(201);

    const cookieWithoutOrigin = await app.request('/api/onboarding/organization', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Forged ${suffix}`, businessUnitLabel: 'Division' }),
    });
    expect(cookieWithoutOrigin.status).toBe(403);

    const forged = await app.request('/api/session', { headers: { Authorization: 'Bearer not-a-real-session-token' } });
    expect(forged.status).toBe(401);
  });
});
