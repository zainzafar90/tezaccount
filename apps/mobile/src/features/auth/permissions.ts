import type { Session } from './session.types';

export function can(session: Session | null | undefined, resource: string, action: string): boolean {
  if (!session?.authenticated || !session.hasOrganization || !session.organization || !session.actorRole) {
    return false;
  }

  const readOnly = session.actorRole === 'viewer' || session.organization.reviewAsOf;

  if (readOnly && !['view', 'print', 'export'].includes(action)) {
    return false;
  }

  if (session.isOrgAdmin || session.actorRole === 'owner') {
    return true;
  }

  const actions = session.permissions?.[resource] ?? [];

  return actions.includes(action) || (action === 'create' && actions.includes('add'));
}

export function accessFor(session: Session) {
  const invoices = can(session, 'sales_invoices', 'view');
  const receipts = can(session, 'tranche_receipts', 'view');
  const customers = can(session, 'customers', 'view');
  const suppliers = can(session, 'suppliers', 'view');
  const cost = session.canViewCost && can(session, 'cost_visibility', 'view');
  const pos = can(session, 'pos_counter', 'add');
  const creditLimitOverride = pos && can(session, 'credit_limit_override', 'approve');

  return {
    invoices,
    salesCredits: can(session, 'sales_credits', 'view'),
    receipts,
    customers,
    suppliers,
    cost,
    pos,
    posPricing: pos || can(session, 'pos_counter', 'view') || invoices || can(session, 'sales_quotations', 'view') || can(session, 'sales_orders', 'view'),
    creditLimitOverride,
    priceLists: can(session, 'products', 'view'),
    khata: invoices || receipts || can(session, 'combined_statements', 'view'),
    publicKhata: can(session, 'public_khata', 'view'),
    newCustomer: customers && can(session, 'customers', 'add'),
    editCustomer: customers && can(session, 'customers', 'modify'),
    newInvoice: can(session, 'sales_invoices', 'add'),
    receive: can(session, 'tranche_receipts', 'add'),
    newSupplier: suppliers && can(session, 'suppliers', 'add'),
    bills: cost && can(session, 'supplier_bills', 'view'),
    supplierCredits: cost && can(session, 'supplier_credits', 'view'),
    payments: cost && can(session, 'supplier_payments', 'view'),
  };
}

export function registerScope(session: Session): string {
  const org = session.organization;

  return JSON.stringify([org?.id, org?.reviewAsOf, org?.isolatedDemo, session.user.id, session.actorRole, accessFor(session)]);
}
