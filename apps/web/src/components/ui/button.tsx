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
    'border-transparent bg-emerald-700 text-white shadow-[var(--ui-shadow-btn-primary)] hover:bg-emerald-800 active:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600',
  dark:
    'border-transparent bg-zinc-900 text-white shadow-[var(--ui-shadow-btn-dark)] hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white',
  outline:
    'border-transparent bg-[var(--ui-bg-base)] text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)] hover:bg-[var(--ui-bg-base-hover)] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]',
  danger:
    'border-transparent bg-rose-600 text-white shadow-[var(--ui-shadow-btn-danger)] hover:bg-rose-700 dark:bg-rose-700 dark:hover:bg-rose-600',
  dangerOutline:
    'border-rose-500/25 bg-[var(--ui-bg-base)] text-rose-700 shadow-2xs hover:bg-rose-500/10 dark:border-rose-400/25 dark:bg-rose-500/5 dark:text-rose-400 dark:hover:bg-rose-500/15',
  ghost:
    'border-transparent bg-transparent text-[var(--ui-fg-subtle)] hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2 text-xs/4',
  sm: 'h-8 px-2.5 text-[13px]/5',
  md: 'h-9 px-3 text-[13px]/5',
};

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
    <button
      type={type}
      className={cn(
        'relative isolate inline-flex cursor-pointer items-center justify-center gap-x-1.5 rounded-md border font-medium whitespace-nowrap transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:pointer-events-none disabled:opacity-45 dark:focus-visible:outline-emerald-400',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      <TouchTarget>{children}</TouchTarget>
    </button>
  );
}
