import { describe, expect, it } from 'vitest';
import { accessFor, can, registerScope } from './permissions';
import { sessionSchema } from './session.types';

const organization = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'Shop', baseCurrency: 'PKR' };
const clerk = sessionSchema.parse({
  authenticated: true,
  organization,
  hasOrganization: true,
  actorRole: 'clerk',
  user: { id: 'one', name: 'Clerk', email: '' },
  permissions: { customers: ['view', 'add'], sales_invoices: ['view'], pos_counter: ['add'] },
});

describe('session permissions', () => {
  it('rejects ill-shaped actions and flags, keeping older cached sessions restricted', () => {
    expect(sessionSchema.safeParse({ ...clerk, permissions: { customers: 'view' } }).success).toBe(false);
    expect(sessionSchema.safeParse({ ...clerk, canViewCost: 'false' }).success).toBe(false);
    expect(sessionSchema.safeParse({ ...clerk, actorRole: 'cashier' }).success).toBe(false);
    expect(accessFor(sessionSchema.parse({ ...clerk, permissions: undefined }))).toMatchObject({ pos: false, cost: false });
  });

  it('denies signed-out and unassigned sessions', () => {
    expect(can(undefined, 'customers', 'view')).toBe(false);
    expect(can({ ...clerk, authenticated: false }, 'customers', 'view')).toBe(false);
    expect(can({ ...clerk, hasOrganization: false }, 'customers', 'view')).toBe(false);
    expect(can({ ...clerk, organization: null }, 'customers', 'view')).toBe(false);
  });

  it('separates Invoice, Receipt and public Khata access from their write permissions', () => {
    const permissions = {
      sales_invoices: ['add'], tranche_receipts: ['view'], customers: ['view', 'modify'], public_khata: ['view'],
    };

    expect(accessFor({ ...clerk, permissions })).toMatchObject({
      invoices: false, newInvoice: true, receipts: true, receive: false, khata: true, publicKhata: true,
      customers: true, editCustomer: true, newCustomer: false, pos: false,
    });
    expect(accessFor({ ...clerk, permissions: { tranche_receipts: ['add'] } })).toMatchObject({
      newInvoice: false, receipts: false, receive: true, khata: false, publicKhata: false,
    });
  });

  it('accepts explicit permissions, including the create alias', () => {
    expect(can(clerk, 'customers', 'create')).toBe(true);
    expect(can(clerk, 'customers', 'modify')).toBe(false);
    expect(accessFor(clerk)).toMatchObject({
      customers: true, newCustomer: true, editCustomer: false, khata: true, receipts: false,
      invoices: true, newInvoice: false, receive: false, pos: true, posPricing: true, creditLimitOverride: false, priceLists: false, publicKhata: false,
    });
    expect(accessFor({ ...clerk, actorRole: 'manager', permissions: { pos_counter: ['add'] } })).toMatchObject({
      pos: true, posPricing: true, creditLimitOverride: false,
    });
    expect(accessFor({ ...clerk, permissions: { ...clerk.permissions, products: ['view'], credit_limit_override: ['approve'] } })).toMatchObject({
      priceLists: true, creditLimitOverride: true,
    });
    expect(accessFor({ ...clerk, permissions: { customers: ['view'] } }).khata).toBe(false);
    expect(accessFor({ ...clerk, permissions: { combined_statements: ['view'] } }).khata).toBe(true);
  });

  it('enforces read-only sessions before admin and explicit grants', () => {
    const viewer = { ...clerk, actorRole: 'viewer' as const, isOrgAdmin: true };
    const review = { ...clerk, organization: { ...organization, reviewAsOf: '2026-05-02' } };

    for (const session of [viewer, review]) {
      expect(can(session, 'customers', 'view')).toBe(true);
      expect(can(session, 'customers', 'add')).toBe(false);
      expect(accessFor(session)).toMatchObject({ editCustomer: false, pos: false, receive: false, newInvoice: false });
    }
  });

  it('honours both the cost flag and the register permissions, even for managers', () => {
    const manager = { ...clerk, actorRole: 'manager' as const, canViewCost: true, permissions: {
      suppliers: ['view', 'add'], supplier_bills: ['view'], cost_visibility: ['view'],
    } };

    expect(accessFor(manager)).toMatchObject({ suppliers: true, newSupplier: true, bills: true, payments: false });
    expect(accessFor({ ...manager, canViewCost: false }).bills).toBe(false);
    expect(accessFor({ ...manager, permissions: { supplier_bills: ['view'] } }).bills).toBe(false);
    expect(accessFor({ ...clerk, actorRole: 'owner' })).toMatchObject({ publicKhata: true, receive: true, bills: false });
    expect(accessFor({ ...clerk, isOrgAdmin: true, canViewCost: true }).payments).toBe(true);
  });

  it('partitions cached registers by organization, user, review and access', () => {
    const scope = registerScope(clerk);

    expect(registerScope({ ...clerk })).toBe(scope);
    expect(registerScope({ ...clerk, user: { ...clerk.user, id: 'two' } })).not.toBe(scope);
    expect(registerScope({ ...clerk, organization: { ...organization, id: 'two' } })).not.toBe(scope);
    expect(registerScope({ ...clerk, organization: { ...organization, reviewAsOf: '2026-05-02' } })).not.toBe(scope);
    expect(registerScope({ ...clerk, permissions: {} })).not.toBe(scope);
  });
});
