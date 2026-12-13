import { Menu, MenuButton, MenuItems, MenuSeparator } from '@headlessui/react';
import { MoreHorizontal } from 'lucide-react';
import { Fragment, useRef, type KeyboardEvent, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { FLYOUT_MOTION, FLYOUT_PANEL } from './field-styles';
import { captureMenuKeys, MenuActionItem, type MenuAction } from './menu-action-item';
import { iconButtonClasses, type IconButtonVariant } from './icon-button';

export type RowAction = MenuAction;

export type RowActionGroup = Array<RowAction | false | null | undefined>;

export interface RowActionMenuProps {
  groups: RowActionGroup[];
  label?: string;
  variant?: IconButtonVariant;
}

export function visibleRowActionGroups(groups: RowActionGroup[]): RowAction[][] {
  return groups
    .map((group) => group.filter((action): action is RowAction => Boolean(action)))
    .filter((group) => group.length > 0);
}

function stopRowClick(event: SyntheticEvent) {
  event.stopPropagation();
}

function stopRowKey(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.stopPropagation();
  }
}

export function RowActionMenu({ groups, label, variant = 'transparent' }: RowActionMenuProps) {
  const { t } = useTranslation('common');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const visible = visibleRowActionGroups(groups);

  if (visible.length === 0) {
    return null;
  }

  return (
    <div className="inline-flex" onClick={stopRowClick} onKeyDown={stopRowKey}>
      <Menu>
        <MenuButton ref={triggerRef} aria-label={label ?? t('fields.actions')} title={label ?? t('fields.actions')} className={iconButtonClasses(variant, 'xs')}>
          <MoreHorizontal />
        </MenuButton>
        <MenuItems
          transition
          anchor={{ to: 'bottom end', gap: 4, padding: 12 }}
          onKeyDownCapture={captureMenuKeys}
          className={cn('z-[70] min-w-44 max-w-[calc(100vw-1.5rem)]', FLYOUT_PANEL, FLYOUT_MOTION)}
        >
          {visible.map((group, index) => (
            <Fragment key={group.map((action) => action.label).join('|')}>
              {index > 0 && <MenuSeparator className="-mx-1 my-1 h-px bg-ui-border-base" />}
              {group.map((action) => (
                <MenuActionItem key={action.label} action={action} triggerRef={triggerRef} />
              ))}
            </Fragment>
          ))}
        </MenuItems>
      </Menu>
    </div>
  );
}
