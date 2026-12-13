import { useEffect } from 'react';
import type { AppSection } from './nav-items';
import { isSettingsSection } from './settings-nav';
import { rememberSettingsReturnUrl } from './settings-return';

export function useSettingsReturnMemory(activeSection: AppSection, navSeq: number) {
  useEffect(() => {
    if (isSettingsSection(activeSection)) {
      return;
    }

    function remember() {
      rememberSettingsReturnUrl(`${window.location.pathname}${window.location.search}`);
    }

    remember();
    window.addEventListener('tezaccount:params', remember);

    return () => window.removeEventListener('tezaccount:params', remember);
  }, [activeSection, navSeq]);
}
