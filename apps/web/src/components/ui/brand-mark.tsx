export interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = 'size-8 shrink-0' }: BrandMarkProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" aria-hidden="true" className={className}>
      <rect width="512" height="512" rx="112" className="fill-ui-fg-base" />
      <rect x="112" y="120" width="288" height="84" rx="42" className="fill-ui-bg-base" />
      <rect x="214" y="120" width="84" height="272" rx="42" className="fill-ui-bg-base" />
      <circle cx="362" cy="350" r="42" fill="#10b981" />
    </svg>
  );
}
