import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { subscribeAppUpdateReady } from './sw-register';

const APP_UPDATE_TOAST_ID = 'app-update-available';

let lastShownVersion = 0;

export function useAppUpdateToast(toasterMounted: boolean): void {
  const { t } = useTranslation('nav');

  useEffect(() => {
    if (!toasterMounted) {
      return;
    }

    return subscribeAppUpdateReady((version) => {
      if (version <= lastShownVersion) {
        return;
      }

      lastShownVersion = version;
      toast.info(t('shell.updateAvailable'), {
        id: APP_UPDATE_TOAST_ID,
        description: t('shell.updateDescription'),
        duration: Infinity,
        action: {
          label: t('shell.reloadAction'),
          onClick: () => window.location.reload(),
        },
        cancel: {
          label: t('shell.laterAction'),
          onClick: () => undefined,
        },
      });
    });
  }, [toasterMounted, t]);
}
