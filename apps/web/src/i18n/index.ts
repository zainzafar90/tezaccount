import i18next, { type BackendModule, type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { documentAttributes, LOCALE_META, localeFromI18nCode, readStoredLocale, type AppLocale } from './locale-meta';
import {
  ALL_NAMESPACES, BOOT_EN_RESOURCES, BOOT_NAMESPACES, isAppNamespace, loadNamespaceBundle, type AppNamespace,
} from './namespace-loaders';

export {
  APP_LOCALES,
  LOCALE_META,
  LOCALE_STORAGE_KEY,
  documentAttributes,
  getLocaleMeta,
  isAppLocale,
  localeFromI18nCode,
  normalizeLocale,
  nextLocaleInCycle,
  type AppLocale,
  type LocaleMeta,
} from './locale-meta';
export type { AppResources } from './locales/en';
export type { AppNamespace } from './namespace-loaders';

const inFlight = new Map<string, Promise<Record<string, unknown>>>();
const requestedNamespaces = new Set<AppNamespace>(BOOT_NAMESPACES);

function fetchNamespace(locale: AppLocale, namespace: AppNamespace): Promise<Record<string, unknown>> {
  const key = `${locale}:${namespace}`;
  const existing = inFlight.get(key);

  if (existing) {
    return existing;
  }

  const task = loadNamespaceBundle(locale, namespace).catch((err) => {
    inFlight.delete(key);
    throw err;
  });

  inFlight.set(key, task);

  return task;
}

const lazyNamespaceBackend: BackendModule = {
  type: 'backend',
  init() {},
  read(language, namespace, callback) {
    if (!isAppNamespace(namespace)) {
      callback(null, {});

      return;
    }

    const locale = localeFromI18nCode(language);

    requestedNamespaces.add(namespace);
    void fetchNamespace(locale, namespace).then(
      (bundle) => callback(null, bundle),
      (err) => callback(err instanceof Error ? err : new Error(String(err)), null)
    );
  },
};

export const i18n: I18nInstance = i18next.createInstance();

void i18n.use(lazyNamespaceBackend).use(initReactI18next).init({
  resources: {
    [LOCALE_META.en.i18nCode]: BOOT_EN_RESOURCES,
  },
  partialBundledLanguages: true,
  lng: LOCALE_META.en.i18nCode,
  fallbackLng: LOCALE_META.en.i18nCode,
  load: 'currentOnly',
  ns: [...BOOT_NAMESPACES],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
  react: { useSuspense: false },
});

async function loadIntoStore(locale: AppLocale, namespaces: readonly AppNamespace[]): Promise<void> {
  const code = LOCALE_META[locale].i18nCode;
  const missing = namespaces.filter((ns) => !i18n.hasResourceBundle(code, ns));

  if (missing.length === 0) {
    return;
  }

  const bundles = await Promise.all(missing.map((ns) => fetchNamespace(locale, ns)));

  missing.forEach((ns, idx) => {
    const bundle = bundles[idx];

    if (bundle) {
      i18n.addResourceBundle(code, ns, bundle, true, true);
    }
  });
}

export async function ensureNamespaces(namespaces: readonly AppNamespace[], locale?: AppLocale): Promise<void> {
  for (const ns of namespaces) {
    requestedNamespaces.add(ns);
  }

  const active = locale ?? localeFromI18nCode(i18n.language);
  const tasks: Array<Promise<void>> = [loadIntoStore('en', namespaces)];

  if (active !== 'en') {
    tasks.push(loadIntoStore(active, namespaces));
  }

  await Promise.all(tasks);
}

export async function ensureLocaleLoaded(locale: AppLocale): Promise<void> {
  await loadIntoStore(locale, [...requestedNamespaces]);
}

export async function ensureAllNamespacesLoaded(): Promise<void> {
  await Promise.all([loadIntoStore('en', ALL_NAMESPACES), loadIntoStore('roman', ALL_NAMESPACES)]);
}

export function applyDocumentLocale(locale: AppLocale): void {
  if (typeof document === 'undefined') {
    return;
  }

  const { dir, lang } = documentAttributes(locale);

  document.documentElement.dir = dir;
  document.documentElement.lang = lang;
  document.title = i18n.getFixedT(LOCALE_META[locale].i18nCode, 'nav')('documentTitle');
}

const initialLocale = readStoredLocale();

applyDocumentLocale(initialLocale);

export async function initStoredLocale(extraNamespaces: readonly AppNamespace[] = []): Promise<void> {
  if (initialLocale !== 'en') {
    await loadIntoStore(initialLocale, BOOT_NAMESPACES);
    await i18n.changeLanguage(LOCALE_META[initialLocale].i18nCode);
    applyDocumentLocale(initialLocale);
  }

  if (extraNamespaces.length > 0) {
    await ensureNamespaces(extraNamespaces, initialLocale).catch(() => undefined);
  }
}

export async function changeAppLocale(locale: AppLocale): Promise<unknown> {
  await ensureLocaleLoaded(locale);

  return i18n.changeLanguage(LOCALE_META[locale].i18nCode);
}
