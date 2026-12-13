import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface ListSearchInputProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  maxLength?: number;
}

export function ListSearchInput({ value, onChange, placeholder, ariaLabel, maxLength = 120 }: ListSearchInputProps) {
  const { t } = useTranslation('ui');
  const label = placeholder ?? t('list.searchPlaceholder');

  return (
    <label className="relative block w-full max-w-xs">
      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ui-fg-muted)]" />
      <input
        type="search"
        maxLength={maxLength}
        value={value}
        aria-label={ariaLabel ?? label}
        placeholder={label}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-field)] ps-8 pe-3 text-[13px]/5 text-[var(--ui-fg-base)] transition-[background-color,border-color,box-shadow] placeholder:text-[var(--ui-fg-muted)] hover:bg-[var(--ui-bg-field-hover)] focus:border-emerald-600 focus:bg-[var(--ui-bg-base)] focus:shadow-[var(--ui-shadow-focus)] focus:outline-none dark:focus:border-emerald-500"
      />
    </label>
  );
}
