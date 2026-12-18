import { ApiError, isTransientFailure } from '../../core/api-error';
import { clearSessionToken, readSessionToken, saveSessionToken } from '../../core/auth-token-store';
import { parseJson, requestJson, sendRequest } from '../../core/http-client';
import { bindIsolatedDemo } from '../../core/isolated-demo';
import { deleteJsonFile, readJsonFile, writeJsonFile } from '../../core/json-file-store';
import { z } from 'zod';
import { sessionSchema, toSessionState, type Session, type SessionState } from './session.types';

const SESSION_FILE = 'session.json';

const signInSchema = z.object({ twoFactorRedirect: z.boolean().optional() });
const onboardSchema = z.object({ organization: z.object({ id: z.string(), name: z.string() }) });

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const response = await sendRequest('/api/auth/sign-in/email', {
    method: 'POST',
    body: { email: email.trim().toLowerCase(), password },
  });
  const body = parseJson(response, signInSchema, 'Sign in');

  if (body.twoFactorRedirect) {
    throw new Error('This account uses two-step sign-in. Turn it off on the web app for now, or use another account.');
  }

  const token = response.headers.get('set-auth-token');

  if (!token) {
    throw new Error('The server did not return a mobile session. Update the API to enable bearer sessions.');
  }

  await saveSessionToken(token);
}

function activateSession(session: Session, offline: boolean): SessionState {
  bindIsolatedDemo(session.organization?.isolatedDemo === true);

  return toSessionState(session, offline);
}

async function clearLocalSession(): Promise<void> {
  bindIsolatedDemo(false);
  deleteJsonFile(SESSION_FILE);
  await clearSessionToken();
}

export function readCachedSession(): SessionState | undefined {
  const cached = readJsonFile(SESSION_FILE, sessionSchema);

  if (cached.status !== 'ok') {
    return undefined;
  }

  const state = activateSession(cached.value, false);

  return state.status === 'ready' ? state : undefined;
}

export async function loadSession(): Promise<SessionState> {
  if (!(await readSessionToken())) {
    bindIsolatedDemo(false);
    deleteJsonFile(SESSION_FILE);

    return { status: 'signed_out' };
  }

  try {
    const session = await requestJson('/api/session', sessionSchema);

    writeJsonFile(SESSION_FILE, session);

    return activateSession(session, false);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await clearLocalSession();

      return { status: 'signed_out' };
    }

    const cached = isTransientFailure(error) ? readJsonFile(SESSION_FILE, sessionSchema) : null;

    if (cached?.status === 'ok') {
      return activateSession(cached.value, true);
    }

    throw error;
  }
}

export async function signOut(): Promise<void> {
  try {
    await sendRequest('/api/auth/sign-out', { method: 'POST', body: {} });
  } finally {
    await clearLocalSession();
  }
}

export async function createOrganization(name: string): Promise<void> {
  await requestJson('/api/onboarding/organization', onboardSchema, { method: 'POST', body: { name: name.trim() } });
}
