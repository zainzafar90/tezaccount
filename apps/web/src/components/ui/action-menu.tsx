import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ChevronDown, Ellipsis } from 'lucide-react';
import { Children, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export interface ActionMenuProps {
  label?: string;
  disabled?: boolean;
  items?: ActionMenuItem[];
  children?: ReactNode;
  align?: 'start' | 'end';
  size?: 'xs' | 'sm';
}

const ITEM = 'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-start text-sm text-ui-fg data-focus:bg-ui-hover disabled:cursor-default disabled:opacity-50 sm:py-1.5';

export function RowAction({ danger, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <MenuItem disabled={props.disabled}>
      <button type="button" className={cn(ITEM, danger && 'text-rose-700! dark:text-rose-300!')} {...props} />
    </MenuItem>
  );
}

export function ActionMenu({ label, disabled, items, children, align = 'end', size = 'sm' }: ActionMenuProps) {
  const { t } = useTranslation(['common', 'ui']);

  if (!items?.length && !Children.toArray(children).length) {
    return null;
  }

  return (
    <Menu>
      <MenuButton
        disabled={disabled}
        aria-label={label ?? t('fields.actions')}
        title={label ?? t('ui:actionMenu.more')}
        className={cn(
          'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md text-sm font-medium text-ui-muted transition-colors hover:bg-ui-hover data-open:bg-ui-hover disabled:cursor-default disabled:opacity-50',
          label ? 'bg-ui-base px-2.5 shadow-control' : 'size-9 sm:size-7',
          label && (size === 'xs' ? 'h-7' : 'h-8')
        )}
      >
        {label ? <>{label}<ChevronDown className="size-3.5" /></> : <Ellipsis className="size-4" />}
      </MenuButton>
      <MenuItems anchor={{ to: align === 'start' ? 'bottom start' : 'bottom end', gap: 4, padding: 8 }}
        modal={false} className="z-[70] max-h-[70dvh] min-w-52 overflow-y-auto rounded-lg bg-ui-base p-1 shadow-flyout outline-none">
        {children}
        {items?.map(item => item.href && !item.disabled ? (
          <MenuItem key={item.label}>
            <a href={item.href} target="_blank" rel="noreferrer" className={ITEM}>{item.icon}{item.label}</a>
          </MenuItem>
        ) : (
          <RowAction key={item.label} danger={item.danger} disabled={item.disabled} onClick={item.onClick}>{item.icon}{item.label}</RowAction>
        ))}
      </MenuItems>
    </Menu>
  );
}
