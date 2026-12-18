import { ApiHttpError, requestJson } from '../../app/http-client';
import { consumeBootSession } from './session-boot';

export interface SessionResponse {
  authenticated: boolean;
  hasOrganization: boolean;
  devMode: boolean;
  user: { id: string; email: string; name: string };
  organization: {
    id: string;
    name: string;
    slug: string;
    reviewAsOf?: string;
    isolatedDemo?: true;
    legalName?: string;
    ntn?: string;
    stn?: string;
    address?: string;
    phone?: string;
    baseCurrency: string;
    fiscalMode: string;
    fbrPosId?: string;
    businessUnitLabel: string;
  } | null;
  actorRole: string | null;
  isOrgAdmin?: boolean;
  canOverrideWarranty: boolean;
  canOverridePrice?: boolean;
  canViewCost?: boolean;
  permissions?: Record<string, string[]>;
}

export function organizationScope(org?: SessionResponse['organization'] | null): string {
  if (!org) {
    return '';
  }

  if (org.reviewAsOf) {
    return org.id + ':review:' + org.reviewAsOf;
  }

  return org.isolatedDemo ? org.id + ':isolated-demo' : org.id;
}

export function workspaceScope(session?: SessionResponse | null) {
  return organizationScope(session?.organization);
}

type MaybeSession = SessionResponse | null | undefined;

export function hasSessionPermission(session: MaybeSession, resourceKey: string, action: string): boolean {
  if (!session || !session.authenticated) {
    return false;
  }

  if (session.organization?.reviewAsOf && !['view', 'print', 'export'].includes(action)) {
    return false;
  }

  if (session.isOrgAdmin || session.actorRole === 'owner') {
    return true;
  }

  if (!session.permissions) {
    return false;
  }

  const actions = session.permissions[resourceKey] ?? [];

  return actions.includes(action) || (action === 'create' && actions.includes('add'));
}

export function canViewPurchaseAmounts(session: MaybeSession) {
  return Boolean(session?.canViewCost) && hasSessionPermission(session, 'cost_visibility', 'view');
}

export function canEditSalePrice(session: MaybeSession) {
  if (!session || !session.authenticated || session.organization?.reviewAsOf) {
    return false;
  }

  if (typeof session.canOverridePrice === 'boolean') {
    return session.canOverridePrice;
  }

  return hasSessionPermission(session, 'price_override', 'approve');
}

export function hasAnySessionPermission(session: MaybeSession, resourceKeys: readonly string[], action = 'view'): boolean {
  return resourceKeys.some((key) => hasSessionPermission(session, key, action));
}

export async function fetchSession(signal?: AbortSignal): Promise<SessionResponse | null> {
  const boot = consumeBootSession<SessionResponse>(signal);

  if (boot) {
    return boot;
  }

  try {
    return await requestJson<SessionResponse>('/api/session', { branchId: null, signal });
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 401) {
      return null;
    }

    throw error;
  }
}

function post<T>(url: string, payload: object) {
  return requestJson<T>(url, { method: 'POST', body: JSON.stringify(payload) });
}

type AuthUser = { user: SessionResponse['user'] };

export function signInWithEmail(payload: { email: string; password: string }) {
  return post<AuthUser>('/api/auth/sign-in/email', payload);
}

export function signUpWithEmail(payload: { name: string; email: string; password: string }) {
  return post<AuthUser>('/api/auth/sign-up/email', payload);
}

export function signOutSession() {
  return post<{ success?: boolean }>('/api/auth/sign-out', {});
}

export function onboardOrganization(payload: { name: string; locale?: 'en' | 'roman'; shopType?: string }) {
  return post<{ ok: boolean; organization: { id: string; name: string } }>('/api/onboarding/organization', payload);
}
