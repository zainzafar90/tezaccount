import { MenuItem } from '@headlessui/react';
import type { KeyboardEvent, MouseEvent, ReactNode, RefObject } from 'react';
import { cn } from './cn';

export interface MenuAction {
  label: string;
  icon?: ReactNode;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export interface MenuActionItemProps {
  action: MenuAction;
  triggerRef: RefObject<HTMLElement | null>;
}

interface FocusTarget {
  focus: (options?: FocusOptions) => void;
}

interface ActivationEvent {
  preventDefault: () => void;
}

interface ItemLookupEvent extends ActivationEvent {
  key: string;
  stopPropagation: () => void;
  currentTarget: { getAttribute: (name: string) => string | null; ownerDocument: { getElementById: (id: string) => { tagName: string; click: () => void } | null } };
}

const ITEM_CLASSES =
  'flex w-full cursor-pointer items-center gap-x-2 whitespace-nowrap rounded-md px-2 py-1.5 text-start text-sm text-ui-fg-base outline-none transition-colors data-focus:bg-ui-tag-neutral-bg data-disabled:cursor-not-allowed data-disabled:text-ui-fg-disabled [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ui-fg-subtle';

const DANGER_CLASSES = 'text-ui-fg-error [&_svg]:text-ui-fg-error';

export function runMenuAction(event: ActivationEvent, close: () => void, trigger: FocusTarget | null, action?: () => void): void {
  event.preventDefault();
  close();
  trigger?.focus({ preventScroll: true });
  action?.();
}

export function clickActiveMenuItem(event: ItemLookupEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') {
    return;
  }

  const id = event.currentTarget.getAttribute('aria-activedescendant');
  const item = id ? event.currentTarget.ownerDocument.getElementById(id) : null;

  if (!item || item.tagName !== 'BUTTON') {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  item.click();
}

export function captureMenuKeys(event: KeyboardEvent<HTMLElement>): void {
  clickActiveMenuItem(event);
}

export function MenuActionItem({ action, triggerRef }: MenuActionItemProps) {
  const className = cn(ITEM_CLASSES, action.danger && DANGER_CLASSES);

  if (action.href) {
    return (
      <MenuItem disabled={action.disabled}>
        <a href={action.href} target="_blank" rel="noreferrer" className={className}>
          {action.icon}
          <span>{action.label}</span>
        </a>
      </MenuItem>
    );
  }

  return (
    <MenuItem disabled={action.disabled}>
      {({ close }) => (
        <button
          type="button"
          onClick={(event: MouseEvent<HTMLButtonElement>) => runMenuAction(event, close, triggerRef.current, action.onClick)}
          className={className}
        >
          {action.icon}
          <span>{action.label}</span>
        </button>
      )}
    </MenuItem>
  );
}
