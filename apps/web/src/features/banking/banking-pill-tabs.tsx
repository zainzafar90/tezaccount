import { cn } from '../../components/ui/cn';

export interface BankingPillTab<T extends string> {
  id: T;
  label: string;
}

export interface BankingPillTabsProps<T extends string> {
  tabs: ReadonlyArray<BankingPillTab<T>>;
  active: T;
  mode?: 'tabs' | 'filter';
  label?: string;
  onChange: (id: T) => void;
}

const PILL_CLASSES =
  'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium text-ui-fg-subtle outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus';

const ACTIVE_CLASSES = 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest';

export function BankingPillTabs<T extends string>({ tabs, active, mode = 'tabs', label, onChange }: BankingPillTabsProps<T>) {
  const isTabs = mode === 'tabs';

  return (
    <div role={isTabs ? 'tablist' : 'group'} aria-label={label} className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 py-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role={isTabs ? 'tab' : undefined}
          aria-selected={isTabs ? tab.id === active : undefined}
          aria-pressed={isTabs ? undefined : tab.id === active}
          onClick={() => onChange(tab.id)}
          className={cn(PILL_CLASSES, tab.id === active && ACTIVE_CLASSES)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
