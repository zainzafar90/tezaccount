import { Tab, TabGroup, TabList } from '@headlessui/react';
import { cn } from '../../components/ui/cn';

export interface ViewTabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface ViewTabsProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<ViewTabOption<T>>;
  variant?: 'pill' | 'underline';
  onChange: (next: T) => void;
}

const TAB_BASE =
  'relative inline-flex shrink-0 cursor-pointer items-center gap-x-1.5 whitespace-nowrap text-sm font-medium text-ui-fg-subtle outline-none transition-[background-color,box-shadow,color,border-color] duration-150 hover:text-ui-fg-base focus-visible:shadow-borders-focus data-selected:text-ui-fg-base';

const VARIANT_CLASSES = {
  pill: 'h-7 rounded-full px-2.5 data-selected:bg-ui-bg-base data-selected:shadow-elevation-card-rest',
  underline: '-mb-px h-11 border-b-2 border-transparent px-1 data-selected:border-ui-fg-base',
};

const LIST_CLASSES = {
  pill: '-m-0.5 gap-1 p-0.5',
  underline: 'gap-5',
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
      <TabList aria-label={label} className={cn('flex max-w-full items-center overflow-x-auto', LIST_CLASSES[variant])}>
        {options.map((option) => (
          <Tab key={option.value} className={cn(TAB_BASE, VARIANT_CLASSES[variant])}>
            {option.label}
            {option.count !== undefined && (
              <>
                {' '}
                <span className="font-mono-num text-ui-fg-muted">{option.count.toLocaleString()}</span>
              </>
            )}
          </Tab>
        ))}
      </TabList>
    </TabGroup>
  );
}
