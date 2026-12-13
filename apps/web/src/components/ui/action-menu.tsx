import { Menu, MenuButton, MenuItems } from '@headlessui/react';
import { ChevronDown } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { buttonClasses } from './button';
import { cn } from './cn';
import { FLYOUT_MOTION, FLYOUT_PANEL } from './field-styles';
import { captureMenuKeys, MenuActionItem, type MenuAction } from './menu-action-item';

export type ActionMenuItem = MenuAction;

export interface ActionMenuProps {
  label?: string;
  items: ActionMenuItem[];
  align?: 'start' | 'end';
  size?: 'xs' | 'sm';
}

export function ActionMenu({ label, items, align = 'end', size = 'sm' }: ActionMenuProps) {
  const { t } = useTranslation('ui');
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <Menu>
      <MenuButton ref={triggerRef} className={buttonClasses('outline', size)}>
        <span>{label ?? t('actionMenu.more')}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 text-ui-fg-muted" />
      </MenuButton>
      <MenuItems
        transition
        anchor={{ to: align === 'end' ? 'bottom end' : 'bottom start', gap: 4, padding: 12 }}
        onKeyDownCapture={captureMenuKeys}
        className={cn('z-[70] min-w-44', FLYOUT_PANEL, FLYOUT_MOTION)}
      >
        {items.map((item) => (
          <MenuActionItem key={item.label} action={item} triggerRef={triggerRef} />
        ))}
      </MenuItems>
    </Menu>
  );
}
