import { describe, expect, it } from 'vitest';
import { JOURNAL_STATUSES } from '@tezaccount/shared';
import { i18n } from '../../i18n';
import { resolveStatusBadge } from '../../components/ui/status-badge';
import type { StatusKey } from '../../components/ui/status-badge-map';

describe('journal status badge', () => {
  const tUr = i18n.getFixedT('ur-Latn', 'common');
  const translate = (key: StatusKey) => tUr(key);

  it('translates every journal status', () => {
    for (const status of JOURNAL_STATUSES) {
      expect(resolveStatusBadge(status, translate).label).not.toBe(status);
    }

    expect(resolveStatusBadge('reversed', translate).label).toBe('Ulta gaya');
    expect(resolveStatusBadge('pending_approval', translate).label).toBe('Manzoori baqi');
  });

  it('colours posted green and reversed red', () => {
    expect(resolveStatusBadge('posted', translate).color).toBe('emerald');
    expect(resolveStatusBadge('reversed', translate).color).toBe('rose');
  });
});
