import { describe, expect, it } from 'vitest';
import { sessionSchema } from '../auth/session.types';
import { appVersionLabel, legalPages, platformBuildNumber, webAppUrl, webAreas } from './web-areas';

const session = sessionSchema.parse({
  authenticated: true,
  hasOrganization: true,
  user: { id: 'u1', email: 'manager@shop.pk', name: 'Manager' },
  organization: { id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'Ali Solar', baseCurrency: 'PKR' },
  actorRole: 'manager',
  canViewCost: true,
});

describe('web areas', () => {
  it('lists all requested paths for an owner', () => {
    expect(webAreas({ ...session, actorRole: 'owner' }).map((area) => area.path)).toEqual([
      '/settings', '/settings?settingsTab=users-roles', '/reports', '/accounts/fixed-assets',
      '/inventory/manufacturing', '/accounts/staff', '/accounts/tax', '/accounts/cash-bank/reconcile',
      '/accounts/journals', '/accounts/chart', '/inventory/warehouses', '/inventory/price-lists',
      '/sales/quotations', '/purchases/orders', '/purchases/bills/new',
    ]);
  });

  it('requires resource access, including for the users tab and reconciliation', () => {
    expect(webAreas(session)).toEqual([]);

    const permissions = { org_profile: ['view'], bank_accounts: ['view'], products: ['view'], sales_reports: ['view'] };

    expect(webAreas({ ...session, permissions }).map((area) => area.path)).toEqual(['/settings', '/reports', '/inventory/price-lists']);
    expect(webAreas({ ...session, permissions: { roles_rbac: ['view'] } })).toHaveLength(2);
  });

  it('protects bill entry with cost, view and add access and excludes viewers', () => {
    const permissions = { supplier_bills: ['view', 'add'], cost_visibility: ['view'] };
    const enabled = { ...session, permissions };

    expect(webAreas(enabled)).toMatchObject([{ path: '/purchases/bills/new' }]);
    expect(webAreas({ ...enabled, actorRole: 'viewer' })).toEqual([]);
    expect(webAreas({ ...enabled, canViewCost: false })).toEqual([]);
    expect(webAreas({ ...enabled, permissions: { ...permissions, supplier_bills: ['view'] } })).toEqual([]);
  });
});

describe('web app URL', () => {
  const api = 'https://api.shop.pk/';
  const path = '/settings?settingsTab=users-roles';

  it('uses an explicit web origin and falls back to the API origin', () => {
    expect(webAppUrl(path, ' http://localhost:5173/ ', api)).toBe(`http://localhost:5173${path}`);
    expect(webAppUrl(path, undefined, api)).toBe(`https://api.shop.pk${path}`);
    expect(webAppUrl(path, ' ', api)).toBe(`https://api.shop.pk${path}`);
  });

  it('rejects malformed, credential-bearing or non-web addresses and unlisted paths', () => {
    expect(() => webAppUrl(path, 'https://', api)).toThrow();
    expect(() => webAppUrl(path, 'https://user@shop.pk', api)).toThrow();
    expect(() => webAppUrl(path, 'javascript:alert(1)', api)).toThrow();
    expect(() => webAppUrl('/other', undefined, api)).toThrow();
  });

  it('opens the public privacy and deletion pages for everyone', () => {
    expect(legalPages.map((page) => webAppUrl(page.path, 'https://tezaccount.com', api))).toEqual([
      'https://tezaccount.com/privacy.html', 'https://tezaccount.com/delete-account.html',
    ]);
  });

  it('formats app version with optional build code, commit/build id, and OTA indicator', () => {
    expect(appVersionLabel({ version: '0.1.2', buildNumber: 9, commitSha: 'abcdef123456' })).toBe('0.1.2 (9) · abcdef12');
    expect(appVersionLabel({ version: '0.1.2', buildNumber: 9, buildId: 'd1d8848a-3dbc' })).toBe('0.1.2 (9) · d1d8848a');
    expect(appVersionLabel({
      version: '0.1.4', buildNumber: 12, commitSha: 'bbab0d55', updateId: '9f8e7d6c-1111', isEmbeddedLaunch: false,
    })).toBe('0.1.4 (12) · bbab0d55 · OTA');
    expect(appVersionLabel({
      version: '0.1.4', buildNumber: 12, updateId: '9f8e7d6c-1111', isEmbeddedLaunch: false,
    })).toBe('0.1.4 (12) · OTA 9f8e7d6c');
    expect(appVersionLabel({ version: '0.1.2' })).toBe('0.1.2');
  });

  it('picks platform-specific native build number without cross-platform leaks', () => {
    expect(platformBuildNumber({ platform: 'ios', iosBuildNumber: '4', androidVersionCode: 12 })).toBe('4');
    expect(platformBuildNumber({ platform: 'ios', iosBuildNumber: null, androidVersionCode: 12 })).toBeNull();
    expect(platformBuildNumber({ platform: 'android', iosBuildNumber: '4', androidVersionCode: 12 })).toBe(12);
    expect(platformBuildNumber({ platform: 'web', iosBuildNumber: '4', androidVersionCode: 12 })).toBe(12);
  });
});
