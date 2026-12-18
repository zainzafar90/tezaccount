import type { AppResources } from './locales/en';
import auth from './locales/en/auth.json';
import common from './locales/en/common.json';
import nav from './locales/en/nav.json';
import ui from './locales/en/ui.json';
import type { AppLocale } from './locale-meta';

export type AppNamespace = keyof AppResources;

export const BOOT_NAMESPACES = ['common', 'nav', 'ui', 'auth'] as const satisfies readonly AppNamespace[];

export const BOOT_EN_RESOURCES = { common, nav, ui, auth } as const;

export const ALL_NAMESPACES = [
  'common', 'nav', 'ui', 'auth', 'dashboard', 'sales', 'ledger', 'purchases', 'settings', 'platform',
  'accounting', 'tax', 'fx', 'banking', 'masters', 'inventory', 'warranty', 'manufacturing', 'pos',
  'workforce', 'reports', 'governance', 'fixed-assets', 'projects',
] as const satisfies readonly AppNamespace[];

type NamespaceLoader = () => Promise<Record<string, unknown>>;

const jsonDefault = (loader: () => Promise<{ default: Record<string, unknown> }>): NamespaceLoader =>
  () => loader().then((mod) => mod.default);

const EN_LOADERS: Record<AppNamespace, NamespaceLoader> = {
  common: async () => common,
  nav: async () => nav,
  ui: async () => ui,
  auth: async () => auth,
  dashboard: jsonDefault(() => import('./locales/en/dashboard.json')),
  sales: jsonDefault(() => import('./locales/en/sales.json')),
  ledger: jsonDefault(() => import('./locales/en/ledger.json')),
  purchases: jsonDefault(() => import('./locales/en/purchases.json')),
  settings: jsonDefault(() => import('./locales/en/settings.json')),
  platform: jsonDefault(() => import('./locales/en/platform.json')),
  accounting: jsonDefault(() => import('./locales/en/accounting.json')),
  tax: jsonDefault(() => import('./locales/en/tax.json')),
  fx: jsonDefault(() => import('./locales/en/fx.json')),
  banking: jsonDefault(() => import('./locales/en/banking.json')),
  masters: jsonDefault(() => import('./locales/en/masters.json')),
  inventory: jsonDefault(() => import('./locales/en/inventory.json')),
  warranty: jsonDefault(() => import('./locales/en/warranty.json')),
  manufacturing: jsonDefault(() => import('./locales/en/manufacturing.json')),
  pos: jsonDefault(() => import('./locales/en/pos.json')),
  workforce: jsonDefault(() => import('./locales/en/workforce.json')),
  reports: () => import('@tezaccount/shared/report-catalogs').then((mod) => mod.REPORT_CATALOGS.en),
  governance: jsonDefault(() => import('./locales/en/governance.json')),
  'fixed-assets': jsonDefault(() => import('./locales/en/fixed-assets.json')),
  projects: jsonDefault(() => import('./locales/en/projects.json')),
};

const ROMAN_LOADERS: Record<AppNamespace, NamespaceLoader> = {
  common: jsonDefault(() => import('./locales/roman/common.json')),
  nav: jsonDefault(() => import('./locales/roman/nav.json')),
  ui: jsonDefault(() => import('./locales/roman/ui.json')),
  auth: jsonDefault(() => import('./locales/roman/auth.json')),
  dashboard: jsonDefault(() => import('./locales/roman/dashboard.json')),
  sales: jsonDefault(() => import('./locales/roman/sales.json')),
  ledger: jsonDefault(() => import('./locales/roman/ledger.json')),
  purchases: jsonDefault(() => import('./locales/roman/purchases.json')),
  settings: jsonDefault(() => import('./locales/roman/settings.json')),
  platform: jsonDefault(() => import('./locales/roman/platform.json')),
  accounting: jsonDefault(() => import('./locales/roman/accounting.json')),
  tax: jsonDefault(() => import('./locales/roman/tax.json')),
  fx: jsonDefault(() => import('./locales/roman/fx.json')),
  banking: jsonDefault(() => import('./locales/roman/banking.json')),
  masters: jsonDefault(() => import('./locales/roman/masters.json')),
  inventory: jsonDefault(() => import('./locales/roman/inventory.json')),
  warranty: jsonDefault(() => import('./locales/roman/warranty.json')),
  manufacturing: jsonDefault(() => import('./locales/roman/manufacturing.json')),
  pos: jsonDefault(() => import('./locales/roman/pos.json')),
  workforce: jsonDefault(() => import('./locales/roman/workforce.json')),
  reports: () => import('@tezaccount/shared/report-catalogs').then((mod) => mod.REPORT_CATALOGS.roman),
  governance: jsonDefault(() => import('./locales/roman/governance.json')),
  'fixed-assets': jsonDefault(() => import('./locales/roman/fixed-assets.json')),
  projects: jsonDefault(() => import('./locales/roman/projects.json')),
};

const LOADERS_BY_LOCALE: Record<AppLocale, Record<AppNamespace, NamespaceLoader>> = {
  en: EN_LOADERS,
  roman: ROMAN_LOADERS,
};

export function isAppNamespace(value: string): value is AppNamespace {
  return Object.prototype.hasOwnProperty.call(EN_LOADERS, value);
}

export function loadNamespaceBundle(locale: AppLocale, namespace: AppNamespace): Promise<Record<string, unknown>> {
  return LOADERS_BY_LOCALE[locale][namespace]();
}
