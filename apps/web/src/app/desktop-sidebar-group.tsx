import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../components/ui/badge';
import { cn } from '../components/ui/cn';
import type { AppSection, ErpSubItem, NavKey } from './nav-items';
import { prefetchSection } from './section-loaders';
import { railFade } from './sidebar-rail-fade';

export interface DesktopSidebarGroupProps {
  groupKey: string;
  icon: LucideIcon;
  labelKey: NavKey;
  items: ErpSubItem[];
  isExpanded: boolean;
  isRail: boolean;
  highlightSection: AppSection;
  atRiskLots: number;
  onToggle: () => void;
  onSelectSection: (section: AppSection) => void;
}

const MOTION = 'duration-200 ease-[var(--ease-out-ui)] motion-reduce:transition-none';

export function DesktopSidebarGroup(props: DesktopSidebarGroupProps) {
  const { groupKey, icon: Icon, labelKey, items, isExpanded, isRail, highlightSection, atRiskLots, onToggle, onSelectSection } = props;
  const { t } = useTranslation('nav');
  const hasActiveChild = items.some((c) => c.id === highlightSection);
  const showGroupBadge = !isExpanded && items.some((c) => c.showRiskBadge) && atRiskLots > 0;
  const panelId = `sidebar-group-${groupKey}`;

  function warmChildren() {
    items.slice(0, 3).forEach((c) => prefetchSection(c.id));
  }

  return (
    <div data-sidebar-group={groupKey}>
      <button
        type="button"
        onClick={onToggle}
        onMouseEnter={warmChildren}
        onFocus={warmChildren}
        aria-expanded={isExpanded}
        aria-controls={panelId}
        title={isRail ? t(labelKey) : undefined}
        className={cn(
          'relative flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-start text-[13px]/5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
          hasActiveChild
            ? 'text-[var(--ui-fg-base)]'
            : 'text-[var(--ui-fg-subtle)] hover:bg-[var(--ui-bg-subtle-hover)] hover:text-[var(--ui-fg-base)]'
        )}
      >
        <Icon className={cn('size-4 shrink-0', hasActiveChild ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--ui-fg-muted)]')} />
        <span className={cn('flex-1', railFade(isRail))}>{t(labelKey)}</span>
        {showGroupBadge && isRail && (
          <span data-sidebar-rail-dot="true" className="absolute start-6 top-1.5 size-2 rounded-full bg-rose-500 ring-2 ring-[var(--ui-bg-subtle)]" />
        )}
        {showGroupBadge && !isRail && (
          <Badge color="rose" className="font-mono-num px-1.5 py-0 text-[10px]">
            {atRiskLots}
          </Badge>
        )}
        <ChevronRight
          className={cn('size-3.5 text-[var(--ui-fg-muted)] transition-[transform,opacity]', MOTION, isExpanded ? 'rotate-90' : 'rtl:rotate-180', isRail && 'opacity-0')}
        />
      </button>

      <div
        id={panelId}
        data-sidebar-panel={isExpanded ? 'open' : 'closed'}
        inert={!isExpanded}
        className={cn('grid transition-[grid-template-rows,opacity]', MOTION, isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mt-0.5 space-y-0.5 py-0.5 ps-[26px]">
            {items.map((child) => {
              const isCurrent = highlightSection === child.id;

              return (
                <button
                  key={child.id}
                  type="button"
                  onMouseEnter={() => prefetchSection(child.id)}
                  onFocus={() => prefetchSection(child.id)}
                  onClick={() => onSelectSection(child.id)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={cn(
                    'flex h-7 w-full cursor-pointer items-center justify-between rounded-md px-2 text-start text-[13px]/5 font-medium transition-[background-color,color,box-shadow]',
                    isCurrent
                      ? 'bg-[var(--ui-bg-base)] text-[var(--ui-fg-base)] shadow-[var(--ui-elevation-card-rest)]'
                      : 'text-[var(--ui-fg-muted)] hover:bg-[var(--ui-bg-subtle-hover)] hover:text-[var(--ui-fg-base)]'
                  )}
                >
                  <span className="truncate">{t(child.labelKey)}</span>
                  {child.showRiskBadge && atRiskLots > 0 && (
                    <Badge color="rose" className="font-mono-num px-1.5 py-0 text-[10px]">
                      {atRiskLots}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
