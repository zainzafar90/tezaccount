import { cn } from './cn';

export interface DividerProps {
  isSoft?: boolean;
  className?: string;
}

export function Divider({ isSoft = false, className }: DividerProps) {
  return (
    <hr
      className={cn(
        'w-full border-t',
        isSoft ? 'border-ui-border-base' : 'border-ui-border-base',
        className
      )}
    />
  );
}
