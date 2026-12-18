import { describe, expect, it } from 'vitest';
import { syncMessage } from './sync-message';

const ready = { online: true, running: false, waiting: 0, needsAttention: false };

describe('sync message', () => {
  it('explains automatic sync even during an offline retry', () => {
    const offline = { ...ready, online: false, running: true };

    expect(syncMessage(offline).title).toContain('keep selling');
    expect(syncMessage({ ...offline, waiting: 1 })).toMatchObject({
      title: 'Offline · 1 sale saved here',
      detail: 'Sales sync when you’re back online.',
    });
  });

  it('distinguishes retry, running, failed and up to date states with compact corner labels', () => {
    expect(syncMessage({ ...ready, waiting: 2 })).toMatchObject({ title: '2 sales waiting to sync', compact: '2 pending', tone: 'wait' });
    expect(syncMessage({ ...ready, waiting: 2, running: true })).toMatchObject({ title: 'Syncing sales…', compact: 'Syncing', tone: 'wait' });
    expect(syncMessage({ ...ready, needsAttention: true })).toMatchObject({ title: 'Check sales below', compact: 'Review', tone: 'warn' });
    expect(syncMessage(ready)).toMatchObject({ title: 'All sales synced', compact: 'All synced', tone: 'ok' });
  });
});
