import { createContext, useContext } from 'react';
import { ClipboardList, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/button';
import { organizationScope, type SessionResponse } from '../features/auth/auth.api';
import { formatDisplayDate } from './format-date';
import type { NavigateFn } from './nav-items';

export const ActiveOrganization = createContext<SessionResponse['organization']>(null);

export function useIsolatedDemo() {
  return Boolean(useContext(ActiveOrganization)?.isolatedDemo);
}

export function useWorkspaceScope() {
  return organizationScope(useContext(ActiveOrganization));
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
    <div role="status" className="mb-3 flex items-start gap-3 rounded-lg border border-ui-tag-blue-border bg-ui-tag-blue-bg px-4 py-3 text-sm text-ui-tag-blue-text">
      <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <strong className="font-semibold">{t('review.title')}</strong>
        <span>{t('review.through')} <time className="font-mono-num" dateTime={date}>{formatDisplayDate(date)}</time></span>
        <span className="text-xs text-ui-tag-blue-text">{t('review.limits')}</span>
      </div>
    </div>
  );
}

export function ReviewNavigation({ onNavigate, demo = false }: { onNavigate: NavigateFn; demo?: boolean }) {
  const { t } = useTranslation('nav');

  return (
    <section className="mx-auto flex max-w-lg flex-col items-center gap-4 py-14 text-center">
      <ClipboardList aria-hidden className="size-9 text-ui-fg-muted" />
      <h2 className="text-lg font-semibold text-ui-fg-base">{demo ? t('review.demoUnavailable') : t('review.unavailable')}</h2>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => onNavigate('sales-invoices')}>{t('review.invoices')}</Button>
        <Button variant="outline" onClick={() => onNavigate('reports')}>{t('menus.reports')}</Button>
      </div>
    </section>
  );
}
