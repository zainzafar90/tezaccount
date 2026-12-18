import { useContext, useSyncExternalStore } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import {
  DEFAULT_DISPLAY_DATE_FORMAT,
  formatDisplayDate,
  type DisplayDateFormat,
} from '../../app/format-date';
import { useWorkspaceScope } from '../../app/review-mode';
import { SESSION_QUERY_KEY, buildWorkspaceKey, scopedQueryKey } from '../../app/workspace-query-key';
import { workspaceScope, type SessionResponse } from '../../features/auth/auth.api';
import type { SmartSettingsResponse } from '../../features/settings/smart-settings.api';
import { SMART_SETTINGS_KEY } from '../../features/settings/smart-settings.queries';

export interface DateTextProps {
  value: string | null | undefined;
  className?: string;
}

const NOOP_SUBSCRIBE = () => () => undefined;

function readDateFormat(raw: DisplayDateFormat | undefined): DisplayDateFormat {
  if (!raw || raw === 'dd/mm/yyyy') {
    return DEFAULT_DISPLAY_DATE_FORMAT;
  }

  return raw;
}

export function useDateFormat(): DisplayDateFormat {
  const qc = useContext(QueryClientContext);
  const contextScope = useWorkspaceScope();
  const subscribe = qc ? (cb: () => void) => qc.getQueryCache().subscribe(cb) : NOOP_SUBSCRIBE;
  const getSnapshot = () => {
    const scope = contextScope || workspaceScope(qc?.getQueryData<SessionResponse | null>(SESSION_QUERY_KEY));
    const settingsKey = scopedQueryKey(SMART_SETTINGS_KEY, buildWorkspaceKey(scope, null, false));

    return readDateFormat(qc?.getQueryData<SmartSettingsResponse>(settingsKey)?.preferences.dateFormat);
  };

  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_DISPLAY_DATE_FORMAT);
}

export function DateText({ value, className }: DateTextProps) {
  const format = useDateFormat();

  return <span className={className}>{formatDisplayDate(value, format)}</span>;
}
