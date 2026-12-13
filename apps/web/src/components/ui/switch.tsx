import { cn } from './cn';

export interface SwitchProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (next: boolean) => void;
}

export function Switch({ id, checked, disabled = false, ariaLabel, onChange }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:shadow-borders-focus',
        checked ? 'bg-ui-bg-interactive' : 'bg-ui-bg-switch-off',
        disabled && 'cursor-not-allowed opacity-50'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none inline-block size-4 rounded-full bg-ui-fg-on-color shadow-xs transition-transform duration-150',
          checked ? 'translate-x-4 rtl:-translate-x-4' : 'translate-x-0'
        )}
      />
    </button>
  );
}
