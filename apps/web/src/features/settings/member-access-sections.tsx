import { useTranslation } from 'react-i18next';
import type { MemberLock } from '@tezaccount/shared';
import { formatDisplayDate, todayPktIsoDate } from '../../app/format-date';
import { useDateFormat } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';

export type MemberLockMode = 'none' | 'fixed_date' | 'rolling_days';

export interface MemberLockSectionProps {
  lockMode: MemberLockMode;
  fixedLockDate: string;
  rollingDays: string;
  onLockMode: (mode: MemberLockMode) => void;
  onFixedLockDate: (value: string) => void;
  onRollingDays: (value: string) => void;
}

export function MemberLockSection(props: MemberLockSectionProps) {
  const { t } = useTranslation('settings');
  const descriptions = {
    none: t('member.lock.none.description'),
    fixed_date: t('member.lock.fixed.description'),
    rolling_days: t('member.lock.rolling.description'),
  };

  return (
    <div className="space-y-3 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3.5">
      <p className="text-xs font-semibold text-ui-fg-base">{t('member.lock.title')}</p>
      <Select
        label={t('member.lock.rule')}
        value={props.lockMode}
        options={[
          { value: 'none', label: t('member.lock.none.label') },
          { value: 'fixed_date', label: t('member.lock.fixed.label') },
          { value: 'rolling_days', label: t('member.lock.rolling.label') },
        ]}
        onChange={(val) => props.onLockMode(val as MemberLockMode)}
      />
      <p className="text-xs text-ui-fg-subtle">{descriptions[props.lockMode]}</p>
      {props.lockMode === 'fixed_date' && (
        <Input id="mem-lock-date" type="date" label={t('member.lock.dateLabel')} value={props.fixedLockDate} onChange={(e) => props.onFixedLockDate(e.target.value)} required />
      )}
      {props.lockMode === 'fixed_date' && props.fixedLockDate >= todayPktIsoDate() && (
        <p role="status" className="text-sm font-medium text-amber-800 dark:text-amber-300">{t('locks.includesToday')}</p>
      )}
      {props.lockMode === 'rolling_days' && (
        <Input id="mem-lock-days" type="number" min={0} max={3650} step={1} label={t('member.lock.daysLabel')} value={props.rollingDays} onChange={(e) => props.onRollingDays(e.target.value)} isMono required />
      )}
    </div>
  );
}

export interface MemberControlItem {
  id: 'hideCost' | 'lockPrice' | 'lockDiscount' | 'strictCredit';
  checked: boolean;
  set: (value: boolean) => void;
}

export interface MemberControlsSectionProps {
  items: MemberControlItem[];
  showActive: boolean;
  isActive: boolean;
  onActive: (value: boolean) => void;
}

export function MemberControlsSection({ items, showActive, isActive, onActive }: MemberControlsSectionProps) {
  const { t } = useTranslation('settings');

  return (
    <div className="space-y-2.5 rounded-lg border border-ui-border-base p-3.5">
      <p className="text-xs font-semibold text-ui-fg-base">{t('member.controls.title')}</p>
      {items.map((ctrl) => (
        <label key={ctrl.id} className="flex cursor-pointer items-start justify-between gap-3 py-1">
          <div>
            <p className="text-xs font-medium text-ui-fg-base">{t(`member.controls.${ctrl.id}.title`)}</p>
            <p className="text-xs text-ui-fg-muted">{t(`member.controls.${ctrl.id}.desc`)}</p>
          </div>
          <input
            type="checkbox"
            checked={ctrl.checked}
            onChange={(e) => ctrl.set(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-emerald-600"
          />
        </label>
      ))}
      {showActive && (
        <label className="flex cursor-pointer items-start justify-between gap-3 border-t border-ui-border-base pt-2.5">
          <div>
            <p className="text-xs font-medium text-ui-fg-base">{t('member.controls.active.title')}</p>
            <p className="text-xs text-ui-fg-muted">{t('member.controls.active.desc')}</p>
          </div>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => onActive(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-emerald-600"
          />
        </label>
      )}
    </div>
  );
}

export function MemberLockLabel({ lock }: { lock: MemberLock | null }) {
  const { t } = useTranslation('settings');
  const format = useDateFormat();

  if (!lock || (lock.lockMode === 'fixed_date' && !lock.fixedLockDate)) {
    return t('locks.unknown');
  }

  if (lock.lockMode === 'fixed_date') {
    return t('users.lock.fixed', { date: formatDisplayDate(lock.fixedLockDate ?? '', format) });
  }

  return lock.lockMode === 'rolling_days' ? t('users.lock.rolling', { count: lock.rollingUnlockDays }) : t('users.lock.none');
}
