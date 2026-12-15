import { describe, expect, it } from 'vitest';
import { sessionSchema, toSessionState, type Session } from './session.types';

const session: Session = {
  authenticated: true,
  hasOrganization: true,
  user: { id: 'u1', email: 'owner@shop.pk', name: 'Owner' },
  organization: { id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'Ali Solar', baseCurrency: 'PKR' },
  actorRole: 'owner',
  isOrgAdmin: true,
  canViewCost: true,
  permissions: {},
};

describe('toSessionState', () => {
  it('routes by sign-in and organization', () => {
    expect(toSessionState(session, false)).toMatchObject({ status: 'ready', offline: false });
    expect(toSessionState({ ...session, organization: null }, false).status).toBe('needs_org');
    expect(toSessionState({ ...session, authenticated: false }, false).status).toBe('signed_out');
  });
});

describe('sessionSchema', () => {
  it('rejects organization IDs that are unsafe as file names', () => {
    expect(sessionSchema.safeParse({ ...session, organization: { ...session.organization, id: '../queue' } }).success).toBe(false);
  });
});
