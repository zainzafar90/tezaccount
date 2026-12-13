import { useId, type ChangeEvent, type InputHTMLAttributes, type Ref } from 'react';
import { cn } from './cn';
import { DatePicker } from './date-picker';
import { MonthSelect } from './month-select';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  isMono?: boolean;
  hasLeadingIcon?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  label,
  isMono = false,
  hasLeadingIcon = false,
  id,
  type,
  value,
  placeholder,
  required,
  disabled,
  className,
  onChange,
  ref,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  if (type === 'month') {
    return (
      <MonthSelect
        id={id}
        label={label}
        ariaLabel={props['aria-label']}
        value={typeof value === 'string' ? value : ''}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
        onChange={(ym) => onChange?.({ target: { value: ym }, currentTarget: { value: ym } } as ChangeEvent<HTMLInputElement>)}
      />
    );
  }

  if (type === 'date') {
    const strVal = typeof value === 'string' ? value : '';

    return (
      <DatePicker
        id={id}
        label={label}
        ariaLabel={props['aria-label']}
        value={strVal}
        min={typeof props.min === 'string' ? props.min : undefined}
        max={typeof props.max === 'string' ? props.max : undefined}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        className={className}
        onChange={(iso) => {
          if (onChange) {
            const synthetic = {
              target: { value: iso },
              currentTarget: { value: iso },
            } as ChangeEvent<HTMLInputElement>;

            onChange(synthetic);
          }
        }}
      />
    );
  }

  const inputNode = (
    <input
      ref={ref}
      id={inputId}
      type={type}
      value={value}
      placeholder={placeholder}
      required={required}
      disabled={disabled}
      onChange={onChange}
      className={cn(
        'block w-full appearance-none rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-field)] py-2 text-base/6 text-[var(--ui-fg-base)] transition-[background-color,border-color,box-shadow] placeholder:text-[var(--ui-fg-muted)] hover:bg-[var(--ui-bg-field-hover)] focus:border-emerald-600 focus:bg-[var(--ui-bg-base)] focus:shadow-[var(--ui-shadow-focus)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:py-1.5 sm:text-[13px]/5 dark:focus:border-emerald-500',
        hasLeadingIcon ? 'ps-8 pe-3' : 'px-2.5',
        isMono && 'font-mono-num',
        className
      )}
      {...props}
    />
  );

  if (!label) {
    return inputNode;
  }

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={inputId}
        className="block text-xs/5 font-medium text-[var(--ui-fg-subtle)]"
      >
        {label}
      </label>
      {inputNode}
    </div>
  );
}
