import { ArrowLeft, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../components/ui/cn';
import { Sidebar, SidebarBody, SidebarDivider, SidebarItem } from '../components/ui/sidebar';
import { useSessionQuery } from '../features/auth/auth.queries';
import { hasAnySessionPermission } from '../features/auth/auth.api';
import type { AppSection, NavigateFn } from './nav-items';
import { prefetchSection } from './section-loaders';
import {
  isSettingsLinkCurrent,
  resolveSettingsTab,
  visibleSettingsGroups,
  type SettingsNavGroup,
  type SettingsNavLabel,
  type SettingsTabId,
} from './settings-nav';

export interface SettingsSidebarProps {
  activeSection: AppSection;
  settingsTab?: string;
  workforce: boolean;
  onBack: () => void;
  onNavigate: NavigateFn;
}

interface SettingsGroupProps {
  group: SettingsNavGroup;
  activeSection: AppSection;
  activeTab: SettingsTabId;
  onNavigate: NavigateFn;
}

function useSettingsLabel() {
  const { t } = useTranslation(['settings', 'nav']);

  return (label: SettingsNavLabel) => (label.ns === 'settings' ? t(label.key, { ns: 'settings' }) : t(label.key, { ns: 'nav' }));
}

function SettingsGroup({ group, activeSection, activeTab, onNavigate }: SettingsGroupProps) {
  const { t } = useTranslation('settings');
  const labelOf = useSettingsLabel();
  const [isOpen, setIsOpen] = useState(true);
  const panelId = `settings-group-${group.id}`;

  return (
    <div className="flex flex-col gap-y-0.5">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex h-7 w-full cursor-pointer items-center justify-between rounded-md px-2 text-sm font-medium text-ui-fg-muted outline-none hover:text-ui-fg-subtle focus-visible:shadow-borders-focus"
      >
        <span>{t(group.headingKey)}</span>
        {isOpen ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
      </button>
      <div id={panelId} hidden={!isOpen} className="flex flex-col gap-y-0.5">
        {group.links.map((item) => (
          <SettingsLinkItem
            key={item.id}
            label={labelOf(item.label)}
            isCurrent={isSettingsLinkCurrent(item, activeSection, activeTab)}
            onWarm={() => prefetchSection(item.section)}
            onSelect={() => onNavigate(item.section, item.params)}
          />
        ))}
      </div>
    </div>
  );
}

function SettingsLinkItem({ label, isCurrent, onWarm, onSelect }: { label: string; isCurrent: boolean; onWarm: () => void; onSelect: () => void }) {
  return (
    <SidebarItem isCurrent={isCurrent} onMouseEnter={onWarm} onFocus={onWarm} onClick={onSelect}>
      <span className="truncate">{label}</span>
    </SidebarItem>
  );
}

export function SettingsSidebar({ activeSection, settingsTab, workforce, onBack, onNavigate }: SettingsSidebarProps) {
  const { t } = useTranslation('settings');
  const { data: session } = useSessionQuery();
  const access = {
    isolatedDemo: Boolean(session?.organization?.isolatedDemo),
    canSeeRecurring: workforce && hasAnySessionPermission(session, ['missed_recurrence', 'recurring_templates']),
  };
  const groups = visibleSettingsGroups(access);
  const activeTab = resolveSettingsTab(settingsTab, access);

  return (
    <Sidebar data-settings-sidebar="true">
      <div className="p-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('hub.back')}
          className="flex h-8 w-full cursor-pointer items-center gap-x-2 rounded-md px-2 text-start text-sm font-medium text-ui-fg-base outline-none transition-colors hover:bg-ui-bg-subtle-hover focus-visible:shadow-borders-focus lg:h-7"
        >
          <ArrowLeft className="size-4 shrink-0 text-ui-fg-subtle rtl:rotate-180" />
          <span>{t('hub.title')}</span>
        </button>
      </div>
      <SidebarDivider />
      <SidebarBody className="gap-y-1">
        {groups.map((group, index) => (
          <div key={group.id} className={cn('flex flex-col gap-y-1', index > 0 && 'pt-1')}>
            {index > 0 && <SidebarDivider className="mx-0 mb-2" />}
            <SettingsGroup group={group} activeSection={activeSection} activeTab={activeTab} onNavigate={onNavigate} />
          </div>
        ))}
      </SidebarBody>
    </Sidebar>
  );
}
