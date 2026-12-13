import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'dark' | 'outline' | 'danger' | 'dangerOutline' | 'ghost';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-ui-button-accent text-ui-fg-on-color shadow-buttons-accent hover:bg-ui-button-accent-hover active:bg-ui-button-accent-pressed',
  dark:
    'bg-ui-button-inverted text-ui-fg-on-inverted shadow-buttons-inverted hover:bg-ui-button-inverted-hover active:bg-ui-button-inverted-pressed',
  outline:
    'bg-ui-button-neutral text-ui-fg-base shadow-buttons-neutral hover:bg-ui-button-neutral-hover active:bg-ui-button-neutral-pressed',
  danger:
    'bg-ui-button-danger text-ui-fg-on-color shadow-buttons-danger hover:bg-ui-button-danger-hover active:bg-ui-button-danger-pressed',
  dangerOutline:
    'bg-ui-button-neutral text-ui-fg-error shadow-buttons-neutral hover:bg-ui-button-neutral-hover active:bg-ui-button-neutral-pressed',
  ghost:
    'bg-ui-button-transparent text-ui-fg-subtle hover:bg-ui-button-transparent-hover hover:text-ui-fg-base active:bg-ui-button-transparent-pressed',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-8 gap-x-1 px-2 text-sm sm:h-7 sm:text-xs',
  sm: 'h-9 gap-x-1.5 px-2.5 text-sm sm:h-8',
  md: 'h-10 gap-x-1.5 px-3 text-sm sm:h-8',
};

export const BUTTON_BASE =
  'relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-md font-medium outline-none transition-[background-color,box-shadow,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:shadow-borders-focus disabled:pointer-events-none disabled:bg-ui-bg-disabled disabled:text-ui-fg-disabled disabled:shadow-buttons-neutral';

export function buttonClasses(variant: ButtonVariant = 'outline', size: ButtonSize = 'md'): string {
  return cn(BUTTON_BASE, VARIANT_CLASSES[variant], SIZE_CLASSES[size]);
}

export function TouchTarget({ children }: { children: ReactNode }) {
  return (
    <>
      <span
        className="absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-x-1/2 -translate-y-1/2 pointer-fine:hidden"
        aria-hidden="true"
      />
      {children}
    </>
  );
}

export function Button({
  variant = 'outline',
  size = 'md',
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button type={type} className={cn(buttonClasses(variant, size), className)} {...props}>
      <TouchTarget>{children}</TouchTarget>
    </button>
  );
}
