import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../components/ui/cn';
import type { PosEntryMode } from './pos-entry-mode';

export interface PosEntryModeSwitchProps {
  value: PosEntryMode;
  onChange: (next: PosEntryMode) => void;
}

const ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

export function PosEntryModeSwitch({ value, onChange }: PosEntryModeSwitchProps) {
  const { t } = useTranslation('pos');
  const options: Array<{ id: PosEntryMode; label: string }> = [
    { id: 'rapid', label: t('rapid.modeRapid') },
    { id: 'catalog', label: t('rapid.modeCatalog') },
  ];

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!ARROW_KEYS.has(event.key)) {
      return;
    }

    const next: PosEntryMode = value === 'rapid' ? 'catalog' : 'rapid';

    event.preventDefault();
    onChange(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-pos-entry-mode="${next}"]`)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t('rapid.modeLabel')}
      onKeyDown={handleKeyDown}
      className="inline-flex rounded-lg bg-ui-bg-component p-0.5 shadow-borders-base"
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="radio"
          data-pos-entry-mode={opt.id}
          aria-checked={value === opt.id}
          tabIndex={value === opt.id ? 0 : -1}
          onClick={() => onChange(opt.id)}
          className={cn(
            'h-7 cursor-pointer rounded-md px-3 text-sm font-medium outline-none transition-[background-color,color,box-shadow] focus-visible:shadow-borders-focus',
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
