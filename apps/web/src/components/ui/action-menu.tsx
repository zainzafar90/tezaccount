import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ChevronDown, MoreHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onClick?: () => void;
}

export interface ActionMenuProps {
  label?: string;
  ariaLabel?: string;
  items: ActionMenuItem[];
  align?: 'start' | 'end';
  size?: 'xs' | 'sm';
  variant?: 'button' | 'icon';
}

export function ActionMenu({
  label,
  ariaLabel,
  items,
  align = 'end',
  size = 'sm',
  variant = 'button',
}: ActionMenuProps) {
  const { t } = useTranslation('ui');

  if (items.length === 0) {
    return null;
  }

  const heightCls = size === 'xs' ? 'h-7 px-2 text-xs' : 'h-8 px-2.5 text-[13px]';
  const anchorTo = align === 'end' ? 'bottom end' : 'bottom start';

  return (
    <Menu as="div" className="relative inline-block text-start">
      <MenuButton
        aria-label={ariaLabel ?? (variant === 'icon' ? (label ?? t('actionMenu.more')) : undefined)}
        className={cn(
          variant === 'icon'
            ? 'inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600'
            : 'inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--ui-bg-base)] font-medium text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)] transition-colors hover:bg-[var(--ui-bg-base-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]',
          variant !== 'icon' && heightCls
        )}
      >
        {variant === 'icon' ? (
          <MoreHorizontal className="size-4" />
        ) : (
          <>
            <span>{label ?? t('actionMenu.more')}</span>
            <ChevronDown className="size-3.5 text-[var(--ui-fg-muted)]" />
          </>
        )}
      </MenuButton>

      <MenuItems
        transition
        anchor={{ to: anchorTo, gap: 4, padding: 12 }}
        className="z-[80] min-w-44 origin-top rounded-lg bg-[var(--ui-bg-base)] p-1 shadow-[var(--ui-elevation-flyout)] transition-[transform,opacity] duration-150 ease-out focus:outline-none data-closed:scale-95 data-closed:opacity-0"
      >
        {items.map((item, idx) => {
          const itemCls = cn(
            'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0',
            item.danger
              ? 'text-rose-600 data-focus:bg-rose-50 dark:text-rose-400 dark:data-focus:bg-rose-500/10'
              : 'text-[var(--ui-fg-base)] data-focus:bg-[var(--ui-bg-base-hover)] [&_svg]:text-[var(--ui-fg-subtle)]',
            item.disabled && 'pointer-events-none opacity-45'
          );

          return (
            <div key={item.label}>
              {item.separatorBefore && idx > 0 && (
                <div role="separator" className="my-1 border-t border-[var(--ui-border-base)]" />
              )}
              <MenuItem disabled={item.disabled}>
                {item.href ? (
                  <a href={item.href} target="_blank" rel="noreferrer" className={itemCls}>
                    {item.icon}
                    <span>{item.label}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={item.disabled}
                    onClick={() => item.onClick?.()}
                    className={itemCls}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                )}
              </MenuItem>
            </div>
          );
        })}
      </MenuItems>
    </Menu>
  );
}
