import type { AppSection } from '../app/app-section';
import { ensureNamespaces, type AppNamespace } from './index';

const SECTION_NAMESPACES: Record<AppSection, readonly AppNamespace[]> = {
  dashboard: ['dashboard'],
  khata: ['ledger', 'sales', 'masters'],
  'sales-quotations': ['sales', 'masters'],
  'sales-quotation-workbench': ['sales', 'masters'],
  'sales-orders': ['sales', 'masters'],
  'sales-invoices': ['sales', 'ledger', 'masters', 'warranty'],
  'sales-returns': ['sales', 'ledger', 'masters', 'warranty'],
  'sales-all': ['sales', 'purchases'],
  'purchases-all': ['purchases', 'sales'],
  'sales-receipts': ['sales', 'ledger', 'masters'],
  'record-receipt': ['sales', 'ledger', 'masters'],
  'sales-customers': ['sales', 'ledger', 'masters'],
  'new-invoice': ['sales', 'ledger', 'masters'],
  pos: ['pos', 'masters', 'sales'],
  'purchase-orders': ['purchases', 'sales', 'ledger', 'masters'],
  purchases: ['purchases', 'sales', 'ledger', 'masters'],
  'purchase-payments': ['purchases', 'sales', 'ledger', 'masters'],
  'purchase-suppliers': ['purchases', 'sales', 'ledger', 'masters'],
  'new-supplier-bill': ['purchases', 'sales', 'masters'],
  banking: ['banking', 'masters'],
  'banking-payments': ['banking', 'masters'],
  'banking-receipts': ['banking', 'masters'],
  'banking-transfers': ['banking', 'masters'],
  'banking-contra': ['banking', 'masters'],
  'banking-reconcile': ['banking', 'masters'],
  'banking-cheques': ['banking', 'masters'],
  'inventory-products': ['masters', 'inventory'],
  'inventory-adjustments': ['inventory', 'masters'],
  'inventory-barcodes': ['inventory', 'masters'],
  warehouses: ['inventory', 'masters'],
  'price-lists': ['inventory', 'masters'],
  warranty: ['warranty', 'masters'],
  manufacturing: ['manufacturing', 'masters'],
  'fixed-assets': ['fixed-assets'],
  'projects-budgets': ['projects'],
  'workforce-employees': ['workforce'],
  'workforce-targets': ['workforce'],
  'workforce-recurring': ['workforce'],
  accounting: ['accounting', 'projects'],
  'accounting-coa': ['accounting', 'projects'],
  tax: ['tax'],
  fx: ['fx'],
  governance: ['governance', 'settings'],
  reports: ['reports', 'sales', 'masters', 'settings'],
  settings: ['settings', 'reports', 'platform', 'governance'],
};

export function namespacesForSection(section: AppSection): readonly AppNamespace[] {
  return SECTION_NAMESPACES[section];
}

export function ensureSectionNamespaces(section: AppSection): Promise<void> {
  return ensureNamespaces(SECTION_NAMESPACES[section]);
}
