import { cn } from '../../components/ui/cn';

export type WorkforceTabKey = 'employees' | 'targets' | 'recurring';

export const WORKFORCE_TAB_KEYS: readonly WorkforceTabKey[] = ['employees', 'targets', 'recurring'];

export const PILL_TAB_LIST = 'flex items-center gap-1 overflow-x-auto py-0.5';

export function pillTabClasses(active: boolean): string {
  return cn(
    'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus',
    active ? 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest' : 'text-ui-fg-subtle'
  );
}

export interface WorkforceTabsProps {
  active: WorkforceTabKey;
  tabs?: readonly WorkforceTabKey[];
  labels: Record<WorkforceTabKey, string>;
  onChange: (tab: WorkforceTabKey) => void;
}

export function WorkforceTabs({ active, labels, onChange, tabs = WORKFORCE_TAB_KEYS }: WorkforceTabsProps) {
  return (
    <div role="tablist" className={PILL_TAB_LIST}>
      {tabs.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={key === active}
          onClick={() => onChange(key)}
          className={pillTabClasses(key === active)}
        >
          {labels[key]}
        </button>
      ))}
    </div>
  );
}
