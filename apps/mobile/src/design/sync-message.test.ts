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

  it('distinguishes retry, running, failed and up to date states', () => {
    expect(syncMessage({ ...ready, waiting: 2 }).title).toBe('2 sales waiting to sync');
    expect(syncMessage({ ...ready, waiting: 2, running: true }).title).toBe('Syncing sales…');
    expect(syncMessage({ ...ready, needsAttention: true }).title).toBe('Check sales below');
    expect(syncMessage(ready).title).toBe('All sales synced');
  });
});
