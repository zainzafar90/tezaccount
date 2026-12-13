import { cn } from '../../components/ui/cn';
import { Switch } from '../../components/ui/switch';

export interface SettingsSwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  ariaLabel: string;
  disabled?: boolean;
  title?: string;
  onChange: (next: boolean) => void;
}

export function SettingsSwitchRow({ id, label, description, checked, ariaLabel, disabled = false, title, onChange }: SettingsSwitchRowProps) {
  return (
    <label
      htmlFor={id}
      title={title}
      className={cn(
        'flex items-center justify-between gap-4 px-4 py-3 transition-colors sm:px-6',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-ui-bg-base-hover'
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ui-fg-base">{label}</span>
        <span className="mt-0.5 block text-sm text-ui-fg-subtle">{description}</span>
      </span>
      <Switch id={id} checked={checked} disabled={disabled} ariaLabel={ariaLabel} onChange={onChange} />
    </label>
  );
}
