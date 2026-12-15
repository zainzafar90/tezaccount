export interface SyncInfo {
  online: boolean;
  running: boolean;
  waiting: number;
  needsAttention: boolean;
}

export function syncMessage({ online, running, waiting, needsAttention }: SyncInfo) {
  const sales = `${waiting} ${waiting === 1 ? 'sale' : 'sales'}`;

  if (!online) {
    const title = waiting ? `Offline · ${sales} saved here` : 'Offline · You can keep selling';

    return { title, detail: 'Sales sync when you’re back online.', icon: 'cloud-offline-outline' } as const;
  }

  if (running) {
    return { title: 'Syncing sales…', icon: 'sync-outline' } as const;
  }

  if (waiting) {
    return { title: `${sales} waiting to sync`, detail: 'Saved on this phone. We’ll retry automatically.', icon: 'time-outline' } as const;
  }

  if (needsAttention) {
    return { title: 'Check sales below', icon: 'alert-circle-outline' } as const;
  }

  return { title: 'All sales synced', icon: 'cloud-done-outline' } as const;
}
