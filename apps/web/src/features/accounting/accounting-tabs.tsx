import { cn } from '../../components/ui/cn';

export interface AccountingTab<T extends string> {
  id: T;
  label: string;
}

export interface AccountingTabsProps<T extends string> {
  tabs: ReadonlyArray<AccountingTab<T>>;
  active: T;
  ariaLabel: string;
  onChange: (next: T) => void;
}

const TAB_CLASSES =
  'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium text-ui-fg-subtle outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus';

const ACTIVE_CLASSES = 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest';

export function AccountingTabs<T extends string>({ tabs, active, ariaLabel, onChange }: AccountingTabsProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex max-w-full items-center gap-1 overflow-x-auto px-0.5 py-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          onClick={() => onChange(tab.id)}
          className={cn(TAB_CLASSES, tab.id === active && ACTIVE_CLASSES)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
