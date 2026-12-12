import { createContext, useContext } from 'react';
import { ClipboardList, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/button';
import type { SessionResponse } from '../features/auth/auth.api';
import { formatDisplayDate } from './format-date';
import type { NavigateFn } from './nav-items';

export const ActiveOrganization = createContext<SessionResponse['organization']>(null);

export function useIsolatedDemo() {
  return Boolean(useContext(ActiveOrganization)?.isolatedDemo);
}

export function useCanDeliver() {
  const org = useContext(ActiveOrganization);

  return Boolean(org && !org.reviewAsOf && !org.isolatedDemo);
}

export function useReviewMode() {
  return Boolean(useContext(ActiveOrganization)?.reviewAsOf);
}

export function ReviewBanner() {
  const { t } = useTranslation('nav');
  const date = useContext(ActiveOrganization)?.reviewAsOf;

  if (!date) {
    return null;
  }

  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-100">
      <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <strong className="font-semibold">{t('review.title')}</strong>
        <span>{t('review.through')} <time className="font-mono-num" dateTime={date}>{formatDisplayDate(date)}</time></span>
        <span className="text-xs text-sky-800 dark:text-sky-200">{t('review.limits')}</span>
      </div>
    </div>
  );
}

export function ReviewNavigation({ onNavigate, demo = false }: { onNavigate: NavigateFn; demo?: boolean }) {
  const { t } = useTranslation('nav');

  return (
    <section className="mx-auto flex max-w-lg flex-col items-center gap-4 py-14 text-center">
      <ClipboardList aria-hidden className="size-9 text-zinc-500 dark:text-zinc-400" />
      <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">{demo ? t('review.demoUnavailable') : t('review.unavailable')}</h2>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => onNavigate('sales-invoices')}>{t('review.invoices')}</Button>
        <Button variant="outline" onClick={() => onNavigate('reports')}>{t('menus.reports')}</Button>
      </div>
    </section>
  );
}
