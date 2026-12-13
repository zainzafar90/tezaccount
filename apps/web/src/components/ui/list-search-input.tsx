import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { FIELD_CLASSES } from './field-styles';

export interface ListSearchInputProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}

export function ListSearchInput({ value, onChange, placeholder }: ListSearchInputProps) {
  const { t } = useTranslation('ui');
  const label = placeholder ?? t('list.searchPlaceholder');

  return (
    <label className="relative block w-full max-w-xs">
      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ui-fg-muted" />
      <input
        type="search"
        value={value}
        aria-label={label}
        placeholder={label}
        onChange={(e) => onChange(e.target.value)}
        className={cn('h-8 w-full ps-8 pe-3 text-base placeholder:text-ui-fg-muted sm:text-sm', FIELD_CLASSES)}
      />
    </label>
  );
}
