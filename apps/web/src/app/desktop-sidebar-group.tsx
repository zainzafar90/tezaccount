import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../components/ui/badge';
import { cn } from '../components/ui/cn';
import { SIDEBAR_ITEM_BASE, SIDEBAR_ITEM_CURRENT, SIDEBAR_ITEM_IDLE } from '../components/ui/sidebar';
import type { AppSection, ErpSubItem, NavKey } from './nav-items';
import { prefetchSection } from './section-loaders';
import type { HoverIntentHandlers } from './use-hover-intent';

export function railFade(isRail: boolean): string {
  return cn('truncate transition-opacity duration-150 motion-reduce:transition-none', isRail && 'opacity-0');
}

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
  warmSectionHandlers?: (section: AppSection) => HoverIntentHandlers;
}

const MOTION = 'duration-200 ease-[var(--ease-out-ui)] motion-reduce:transition-none';

export function DesktopSidebarGroup(props: DesktopSidebarGroupProps) {
  const { groupKey, icon: Icon, labelKey, items, isExpanded, isRail, highlightSection, atRiskLots, onToggle, onSelectSection, warmSectionHandlers } = props;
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
        className={cn('relative', SIDEBAR_ITEM_BASE, SIDEBAR_ITEM_IDLE, hasActiveChild && !isExpanded && 'text-ui-fg-base')}
      >
        <Icon className="size-4 shrink-0" />
        <span className={cn('flex-1', railFade(isRail))}>{t(labelKey)}</span>
        {showGroupBadge && isRail && (
          <span data-sidebar-rail-dot="true" className="absolute start-6 top-1 size-2 rounded-full bg-ui-tag-red-icon ring-2 ring-ui-bg-subtle" />
        )}
        {showGroupBadge && !isRail && (
          <Badge color="rose" className="font-mono-num h-4 px-1 text-[11px]">
            {atRiskLots}
          </Badge>
        )}
        <ChevronRight
          className={cn('size-3.5 text-ui-fg-muted transition-[transform,opacity]', MOTION, isExpanded ? 'rotate-90' : 'rtl:rotate-180', isRail && 'opacity-0')}
        />
      </button>

      <div
        id={panelId}
        data-sidebar-panel={isExpanded ? 'open' : 'closed'}
        inert={!isExpanded}
        className={cn('grid transition-[grid-template-rows,opacity]', MOTION, isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-y-0.5 pt-0.5 pb-1">
            {items.map((child) => {
              const isCurrent = highlightSection === child.id;

              const warmProps = warmSectionHandlers
                ? warmSectionHandlers(child.id)
                : { onMouseEnter: () => prefetchSection(child.id), onFocus: () => prefetchSection(child.id) };

              return (
                <button
                  key={child.id}
                  type="button"
                  {...warmProps}
                  onClick={() => onSelectSection(child.id)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={cn(
                    SIDEBAR_ITEM_BASE,
                    'justify-between ps-8',
                    isCurrent ? SIDEBAR_ITEM_CURRENT : 'text-ui-fg-muted hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base'
                  )}
                >
                  <span className="truncate">{t(child.labelKey)}</span>
                  {child.showRiskBadge && atRiskLots > 0 && (
                    <Badge color="rose" className="font-mono-num h-4 px-1 text-[11px]">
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
