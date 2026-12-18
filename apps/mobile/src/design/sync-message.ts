export interface SyncInfo {
  online: boolean;
  running: boolean;
  waiting: number;
  needsAttention: boolean;
}

export interface SyncBadge {
  title: string;
  compact: string;
  detail?: string;
  icon: 'cloud-offline-outline' | 'sync-outline' | 'time-outline' | 'alert-circle-outline' | 'cloud-done-outline';
  tone: 'ok' | 'wait' | 'warn' | 'offline';
}

export function syncMessage({ online, running, waiting, needsAttention }: SyncInfo): SyncBadge {
  const sales = `${waiting} ${waiting === 1 ? 'sale' : 'sales'}`;

  if (!online) {
    const title = waiting ? `Offline · ${sales} saved here` : 'Offline · You can keep selling';

    return { title, compact: waiting ? `Offline (${waiting})` : 'Offline', detail: 'Sales sync when you’re back online.', icon: 'cloud-offline-outline', tone: 'offline' };
  }

  if (running) {
    return { title: 'Syncing sales…', compact: 'Syncing', icon: 'sync-outline', tone: 'wait' };
  }

  if (waiting) {
    return { title: `${sales} waiting to sync`, compact: `${waiting} pending`, detail: 'Saved on this phone. We’ll retry automatically.', icon: 'time-outline', tone: 'wait' };
  }

  if (needsAttention) {
    return { title: 'Check sales below', compact: 'Review', icon: 'alert-circle-outline', tone: 'warn' };
  }

  return { title: 'All sales synced', compact: 'All synced', icon: 'cloud-done-outline', tone: 'ok' };
}
