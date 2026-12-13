import { Tab, TabGroup, TabList } from '@headlessui/react';
import { cn } from './cn';

export interface ViewTabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  dataAttr?: Record<string, string>;
}

export interface ViewTabsProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<ViewTabOption<T>>;
  variant?: 'pill' | 'underline';
  onChange: (next: T) => void;
}

const TAB_BASE =
  'relative inline-flex shrink-0 cursor-pointer items-center gap-x-1.5 whitespace-nowrap text-[13px]/5 font-medium text-[var(--ui-fg-subtle)] outline-none transition-[background-color,box-shadow,color,border-color] duration-150 hover:text-[var(--ui-fg-base)] focus-visible:shadow-[var(--ui-shadow-focus)] data-selected:text-[var(--ui-fg-base)]';

const VARIANT_CLASSES = {
  pill: 'h-7 rounded-full px-2.5 data-selected:bg-[var(--ui-bg-base)] data-selected:shadow-[var(--ui-elevation-card-rest)]',
  underline: '-mb-px h-10 border-b-2 border-transparent px-1 data-selected:border-[var(--ui-fg-base)]',
};

const LIST_CLASSES = {
  pill: 'inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--ui-bg-subtle)] p-0.5 overflow-x-auto',
  underline: 'flex max-w-full items-center gap-5 overflow-x-auto',
};

export function ViewTabs<T extends string>({ label, value, options, variant = 'pill', onChange }: ViewTabsProps<T>) {
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

  function handleChange(index: number) {
    const next = options[index];

    if (next) {
      onChange(next.value);
    }
  }

  return (
    <TabGroup selectedIndex={selectedIndex} onChange={handleChange}>
      <TabList aria-label={label} className={LIST_CLASSES[variant]}>
        {options.map((option) => (
          <Tab key={option.value} className={cn(TAB_BASE, VARIANT_CLASSES[variant])} {...option.dataAttr}>
            <span>{option.label}</span>
            {option.count !== undefined && (
              <span className="font-mono-num text-xs text-[var(--ui-fg-muted)]">{option.count.toLocaleString()}</span>
            )}
          </Tab>
        ))}
      </TabList>
    </TabGroup>
  );
}
