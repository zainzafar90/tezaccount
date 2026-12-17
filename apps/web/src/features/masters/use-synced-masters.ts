import { useEffect, useSyncExternalStore } from 'react';
import { getActiveBranchId, subscribeActiveBranch } from '../../app/active-branch';
import { useWorkspaceScope } from '../../app/review-mode';
import { workspaceScope } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import type { SearchPartyHit, SearchProductHit } from './masters-search.api';
import { ensureMastersSynced, getMastersSyncSnapshot, subscribeMastersSync, type SyncEntityType } from './masters-sync-store';

function buildSyncScopeKey(
  userId: string | undefined,
  scope: string,
  branchKey: string,
  canViewCost: boolean,
  type: SyncEntityType
): string {
  if (!userId || !scope) {
    return '';
  }

  const branchPart = type === 'products' ? `${branchKey}:${canViewCost ? '1' : '0'}` : 'all';

  return `${userId}:${scope}:${branchPart}:${type}`;
}

export function useSyncedMasters<T extends SearchPartyHit | SearchProductHit>(
  type: SyncEntityType,
  enabled = true
) {
  const session = useSessionQuery().data;
  const branchKey = useSyncExternalStore(subscribeActiveBranch, getActiveBranchId, getActiveBranchId) ?? '';
  const scope = useWorkspaceScope() || workspaceScope(session);
  const key = enabled ? buildSyncScopeKey(session?.user.id, scope, branchKey, Boolean(session?.canViewCost), type) : '';
  const branchId = type === 'products' ? (branchKey || null) : undefined;

  const state = useSyncExternalStore(
    (onStoreChange) => (key ? subscribeMastersSync(key, onStoreChange) : () => {}),
    () => getMastersSyncSnapshot<T>(key),
    () => getMastersSyncSnapshot<T>('')
  );

  useEffect(() => {
    if (!key) {
      return;
    }

    void ensureMastersSynced(key, type, false, branchId);

    const onReconnect = () => {
      void ensureMastersSynced(key, type, false, branchId);
    };

    window.addEventListener('focus', onReconnect);
    window.addEventListener('online', onReconnect);

    return () => {
      window.removeEventListener('focus', onReconnect);
      window.removeEventListener('online', onReconnect);
    };
  }, [key, type, branchId]);

  return state;
}
