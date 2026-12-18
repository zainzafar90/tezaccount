import { PageSkeleton, type PageSkeletonVariant } from '../components/ui/page-skeleton';
import { PosPageSkeleton } from '../features/pos/pos-page-skeleton';
import type { AppSection } from './nav-items';

const SPLIT_SECTIONS = new Set<AppSection>(['khata', 'reports', 'price-lists', 'settings']);
const FORM_SECTIONS = new Set<AppSection>(['new-invoice', 'record-receipt', 'new-supplier-bill', 'sales-quotation-workbench']);

export function isFormSection(section: AppSection): boolean {
  return FORM_SECTIONS.has(section);
}

export function skeletonVariantFor(section: AppSection): PageSkeletonVariant {
  if (section === 'dashboard') {
    return 'dashboard';
  }

  if (SPLIT_SECTIONS.has(section)) {
    return 'split';
  }

  return FORM_SECTIONS.has(section) ? 'form' : 'table';
}

export function SectionSkeleton({ section, label }: { section: AppSection; label: string }) {
  if (section === 'pos') {
    return <PosPageSkeleton label={label} />;
  }

  return <PageSkeleton variant={skeletonVariantFor(section)} label={label} />;
}
