import type { ButtonHTMLAttributes } from 'react';
import { cn } from './cn';

export type IconButtonVariant = 'outline' | 'transparent';
export type IconButtonSize = 'xs' | 'sm';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

const VARIANT_CLASSES: Record<IconButtonVariant, string> = {
  outline: 'bg-ui-button-neutral shadow-buttons-neutral hover:bg-ui-button-neutral-hover active:bg-ui-button-neutral-pressed data-open:bg-ui-button-neutral-pressed',
  transparent: 'bg-ui-button-transparent hover:bg-ui-button-transparent-hover active:bg-ui-button-transparent-pressed data-open:bg-ui-button-transparent-pressed',
};

const SIZE_CLASSES: Record<IconButtonSize, string> = {
  xs: 'size-8 sm:size-6 [&_svg]:size-4',
  sm: 'size-9 sm:size-7 [&_svg]:size-4',
};

export function iconButtonClasses(variant: IconButtonVariant = 'outline', size: IconButtonSize = 'sm'): string {
  return cn(
    'relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md text-ui-fg-subtle outline-none transition-[background-color,box-shadow,color] duration-150 hover:text-ui-fg-base focus-visible:shadow-borders-focus disabled:pointer-events-none disabled:text-ui-fg-disabled',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size]
  );
}

export function IconButton({ variant = 'outline', size = 'sm', type = 'button', className, ...props }: IconButtonProps) {
  return <button type={type} className={cn(iconButtonClasses(variant, size), className)} {...props} />;
}
