import { useEffect } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { useUrlParam } from '../../app/url-state';
import { cn } from '../../components/ui/cn';
import { Input } from '../../components/ui/input';
import { useRegisterRanges } from '../../components/ui/register-ranges';
import { nextSortState, type SortDir } from '../../components/ui/sortable-header';
import { normalizeMasterStatus, STATUS_FILTER_OPTIONS, type MasterStatusFilter } from './masters-directory-rows';
import type { DirectoryContact } from './party-directory.api';

export function useDirectoryFilters(view: 'party' | 'products' | 'masters') {
  const list = useUrlPagedList('', 50);
  const [rawStatus, setStatus] = useUrlParam('status', view === 'party' ? 'all' : 'active');
  const [sortBy, setSortBy] = useUrlParam('sortBy', '');
  const [direction, setSortDir] = useUrlParam('sortDir', 'asc');
  const sortDir: SortDir = direction === 'desc' ? 'desc' : 'asc';
  const status = normalizeMasterStatus(rawStatus);
  const resetPage = () => list.setPage(0);
  const ranges = useRegisterRanges({ amount: view === 'products', balance: view === 'party', resetPage });

  function onSort(key: string) {
    const numeric = ['creditLimit', 'balance', 'stockOnHand', 'salePrice'].includes(key);
    const next = nextSortState(sortBy, sortDir, key, numeric ? 'desc' : 'asc');

    setSortBy(next.sortBy);
    setSortDir(next.sortDir);
    resetPage();
  }

  function updateStatus(value: MasterStatusFilter) {
    setStatus(value);
    resetPage();
  }

  function clearSort() {
    setSortBy('');
    setSortDir('asc');
    resetPage();
  }

  return {
    list, status, updateStatus, clearSort, resetPage, ranges,
    sort: { activeSortBy: sortBy, activeSortDir: sortDir, onSort },
    params: { ...list.params, ...ranges.params, status, sortBy: sortBy || undefined, sortDir: sortBy ? sortDir : undefined },
  };
}

type Filters = ReturnType<typeof useDirectoryFilters>;

export function useDirectoryPagePending(
  list: Filters['list'], total: number | undefined, isPlaceholderData: boolean
) {
  const { page, pageSize, setPage } = list;
  const pending = isPlaceholderData || list.search.trim() !== (list.params.q ?? '');

  useEffect(() => {
    if (!pending && total !== undefined && page > 0 && page * pageSize >= total) {
      setPage(Math.max(0, Math.ceil(total / pageSize) - 1));
    }
  }, [pending, page, pageSize, setPage, total]);

  return pending;
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

export interface SegmentedButtonsProps<T extends string> {
  label: string;
  value: T;
  options: Array<SegmentedOption<T>>;
  className?: string;
  onChange: (next: T) => void;
}

export function SegmentedButtons<T extends string>({ label, value, options, className, onChange }: SegmentedButtonsProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex max-w-full shrink-0 overflow-x-auto rounded-lg bg-ui-bg-subtle p-0.5 shadow-borders-base', className)}
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-pressed={value === opt.id}
          onClick={() => onChange(opt.id)}
          className={cn(
            'h-7 shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 text-sm font-medium outline-none transition-colors focus-visible:shadow-borders-focus',
            value === opt.id
              ? 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest'
              : 'text-ui-fg-subtle hover:text-ui-fg-base'
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function DirectoryStatus({ status, onChange }: { status: MasterStatusFilter; onChange: (next: MasterStatusFilter) => void }) {
  const { t } = useTranslation('masters');

  return (
    <SegmentedButtons
      label={t('page.statusFilterAria')}
      value={status}
      options={STATUS_FILTER_OPTIONS.map((opt) => ({ id: opt.id, label: t(opt.labelKey) }))}
      onChange={onChange}
    />
  );
}

export function PartyFilters({ filters, placeholder, balance = true }: { filters: Filters; placeholder: string; balance?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
        <Input value={filters.list.search} maxLength={120} onChange={(e) => filters.list.setSearch(e.target.value)} placeholder={placeholder} hasLeadingIcon />
      </div>
      <DirectoryStatus status={filters.status} onChange={filters.updateStatus} />
      {balance && filters.ranges.controls}
    </div>
  );
}

export function PartyContact({ party }: { party: DirectoryContact }) {
  const phone = [...new Set([party.phone, party.mobile].filter(Boolean))].join(' · ');

  return (
    <div>
      {party.contactName && <p>{party.contactName}</p>}
      <p dir="ltr">{phone || '—'}</p>
      {party.email && <p className="text-xs text-ui-fg-muted">{party.email}</p>}
    </div>
  );
}
