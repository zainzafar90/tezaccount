import { resolveApiUrl } from '../../core/api-url';
import { accessFor, can } from '../auth/permissions';
import type { Session } from '../auth/session.types';

interface WebArea {
  title: string;
  description: string;
  path: string;
  resources: string[];
}

export const legalPages = [
  { title: 'Privacy policy', description: 'How we handle your data', path: '/privacy.html' },
  { title: 'Delete account', description: 'Ask us to delete your account and data', path: '/delete-account.html' },
] as const;

const areas: WebArea[] = [
  {
    title: 'Settings', description: 'Organization details and preferences', path: '/settings',
    resources: ['org_profile', 'branches', 'roles_rbac', 'user_policies', 'fiscal_mode', 'tax_rates', 'currencies_fx', 'audit_log'],
  },
  {
    title: 'Users & roles', description: 'Team access and permissions', path: '/settings?settingsTab=users-roles',
    resources: ['roles_rbac', 'user_policies'],
  },
  {
    title: 'Reports', description: 'Sales, purchases and financial reports', path: '/reports',
    resources: ['general_reports', 'trial_balance', 'sales_reports', 'purchase_reports', 'inventory_reports', 'bank_reports', 'analytical_reports', 'cash_accounting'],
  },
  {
    title: 'Fixed assets', description: 'Asset register and depreciation', path: '/accounts/fixed-assets',
    resources: ['asset_register', 'depreciation_runs', 'asset_disposals', 'asset_reports'],
  },
  {
    title: 'Manufacturing', description: 'Bills of materials and assembly jobs', path: '/inventory/manufacturing',
    resources: ['boms', 'assembly_jobs', 'lc_register', 'landed_cost_vouchers'],
  },
  {
    title: 'Staff & payroll', description: 'Employee records and pay', path: '/accounts/staff',
    resources: ['employees'],
  },
  {
    title: 'Tax', description: 'Tax rates, remittances and returns', path: '/accounts/tax',
    resources: ['tax_rates', 'tax_regions', 'wht_remittances', 'iris_annex_j', 'iris_annex_h1', 'tax_return_export'],
  },
  {
    title: 'Bank reconciliation', description: 'Match bank statements to your books', path: '/accounts/cash-bank/reconcile',
    resources: ['bank_reconciliation'],
  },
  {
    title: 'Journals', description: 'Journal Entries and the daybook', path: '/accounts/journals',
    resources: ['manual_journals', 'gl_daybook', 'trial_balance'],
  },
  {
    title: 'Chart of accounts', description: 'Ledger accounts and balances', path: '/accounts/chart',
    resources: ['coa_nominals'],
  },
  {
    title: 'Warehouses', description: 'Stock locations and transfers', path: '/inventory/warehouses',
    resources: ['warehouses', 'stock_transfers'],
  },
  {
    title: 'Price lists', description: 'Create and edit customer pricing tiers', path: '/inventory/price-lists',
    resources: ['products'],
  },
  {
    title: 'Quotations', description: 'Quotes for your customers', path: '/sales/quotations',
    resources: ['sales_quotations'],
  },
  {
    title: 'Purchase orders', description: 'Orders placed with suppliers', path: '/purchases/orders',
    resources: ['purchase_orders'],
  },
  {
    title: 'New supplier bill', description: 'Enter a bill from a supplier', path: '/purchases/bills/new',
    resources: ['supplier_bills'],
  },
];

export function webAreas(session: Session) {
  const access = accessFor(session);

  return areas.filter((area) => {
    if (area.path === '/purchases/bills/new') {
      return access.bills && can(session, 'supplier_bills', 'add');
    }

    return area.resources.some((resource) => can(session, resource, 'view'));
  });
}

export function webAppUrl(path: string, webUrl: unknown, apiUrl: unknown) {
  const configured = typeof webUrl === 'string' ? webUrl.trim() : '';
  const base = new URL(resolveApiUrl(configured || apiUrl));

  if (base.username || base.password || base.search || base.hash || ![...areas, ...legalPages].some((area) => area.path === path)) {
    throw new Error('Check the web app address.');
  }

  return base.href.replace(/\/+$/, '') + path;
}

export function platformBuildNumber(info: {
  platform: string;
  iosBuildNumber?: string | number | null;
  androidVersionCode?: string | number | null;
}): string | number | null {
  if (info.platform === 'ios') {
    return info.iosBuildNumber ?? null;
  }

  if (info.platform === 'android') {
    return info.androidVersionCode ?? null;
  }

  return info.androidVersionCode ?? info.iosBuildNumber ?? null;
}

export function appVersionLabel(info: {
  version?: string | null;
  buildNumber?: string | number | null;
  buildId?: unknown;
  commitSha?: unknown;
  updateId?: string | null;
  isEmbeddedLaunch?: boolean;
}): string {
  const version = info.version?.trim() || '0.0.0';
  const buildNum = info.buildNumber !== null && info.buildNumber !== undefined ? String(info.buildNumber).trim() : '';
  const sha = typeof info.commitSha === 'string' ? info.commitSha.trim().slice(0, 8) : '';
  const id = typeof info.buildId === 'string' ? info.buildId.trim().slice(0, 8) : '';
  const ota = info.isEmbeddedLaunch === false && info.updateId ? info.updateId.trim().slice(0, 8) : '';
  const suffix = sha || id;
  const base = buildNum ? `${version} (${buildNum})` : version;

  if (ota && suffix) {
    return `${base} · ${suffix} · OTA`;
  }

  if (ota) {
    return `${base} · OTA ${ota}`;
  }

  return suffix ? `${base} · ${suffix}` : base;
}
