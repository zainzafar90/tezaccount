import type { ReactNode } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { AlertTriangle } from 'lucide-react';
import { Button, buttonClasses, type ButtonSize, type ButtonVariant } from './button';
import { cn } from './cn';
import { FLYOUT_MOTION, FLYOUT_PANEL } from './field-styles';

export interface ConfirmPopoverProps {
  triggerLabel: string;
  triggerIcon?: ReactNode;
  triggerVariant?: ButtonVariant;
  triggerSize?: ButtonSize;
  triggerAriaLabel?: string;
  disabled?: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmPopover({
  triggerLabel,
  triggerIcon,
  triggerVariant = 'ghost',
  triggerSize = 'xs',
  triggerAriaLabel,
  disabled = false,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  pending = false,
  onConfirm,
}: ConfirmPopoverProps) {
  return (
    <Popover className="relative inline-flex">
      <PopoverButton
        type="button"
        disabled={disabled}
        aria-label={triggerAriaLabel}
        className={buttonClasses(triggerVariant, triggerSize)}
      >
        {triggerIcon}
        {triggerLabel && <span>{triggerLabel}</span>}
      </PopoverButton>

      <PopoverPanel
        transition
        data-confirm-popover="true"
        anchor={{ to: 'bottom end', gap: 6, padding: 12 }}
        className={cn(
          'z-[90] w-72 max-w-[calc(100vw-2rem)] p-3.5 text-start',
          FLYOUT_PANEL,
          FLYOUT_MOTION
        )}
      >
        {({ close }) => (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              {danger && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />}
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-ui-fg-base">{title}</p>
                <p className="text-xs leading-relaxed text-ui-fg-subtle">{description}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5">
              <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => close()}>
                {cancelLabel}
              </Button>
              <Button
                type="button"
                size="xs"
                variant={danger ? 'danger' : 'primary'}
                disabled={pending}
                onClick={() => {
                  close();
                  void onConfirm();
                }}
              >
                {confirmLabel}
              </Button>
            </div>
          </div>
        )}
      </PopoverPanel>
    </Popover>
  );
}
