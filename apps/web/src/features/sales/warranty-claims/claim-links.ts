import type { MouseEvent } from 'react';
import { buildNavUrl } from '../../../app/nav-params';

export function customerLedgerUrl(customerId: string): string {
  return buildNavUrl('khata', { party: customerId });
}

export function isPlainLeftClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
