import * as Updates from 'expo-updates';
import { useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { logFailure } from '../../core/api-error';
import { describeOtaUpdate, otaRestartWarning } from '../../core/app-update-state';
import { RegisterRow } from '../../design/register';
import { useToast } from '../../design/toast';
import { colors } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { cartItemCount } from '../pos/pos-cart';
import { usePos } from '../pos/pos-provider';

interface UpdateRowProps {
  cartCount?: number;
  hasPendingCredit?: boolean;
}

export function useOtaRunningInfo() {
  const { currentlyRunning } = Updates.useUpdates();

  return {
    updateId: currentlyRunning.updateId ?? null,
    isEmbeddedLaunch: currentlyRunning.isEmbeddedLaunch,
  };
}

export function AppUpdateRow({ cartCount = 0, hasPendingCredit = false }: UpdateRowProps) {
  const { online } = useWorkspace();
  const toast = useToast();
  const updates = Updates.useUpdates();
  const [manualBusy, setManualBusy] = useState(false);

  const row = describeOtaUpdate({
    enabled: Updates.isEnabled,
    online,
    channel: updates.currentlyRunning.channel,
    isChecking: updates.isChecking,
    isDownloading: updates.isDownloading,
    isUpdatePending: updates.isUpdatePending,
    isRestarting: updates.isRestarting,
    manualBusy,
  });

  const applyReload = () => {
    void Updates.reloadAsync().catch((error) => {
      logFailure('Apply app update', error);
      toast('Could not restart to apply the update.');
    });
  };

  const checkNow = async () => {
    if (!online) {
      toast('Connect to the internet to check for updates.');

      return;
    }

    setManualBusy(true);

    try {
      const result = await Updates.checkForUpdateAsync();

      if (!result.isAvailable) {
        toast('App is up to date.');

        return;
      }

      const fetched = await Updates.fetchUpdateAsync();

      toast(fetched.isNew ? 'Update ready. Tap Restart to apply.' : 'App is up to date.');
    } catch (error) {
      logFailure('Check app update', error);
      toast('Could not check for updates right now.');
    } finally {
      setManualBusy(false);
    }
  };

  const handlePress = () => {
    if (row.action === 'restart') {
      const warning = otaRestartWarning({ cartCount, hasPendingCredit });

      if (warning) {
        Alert.alert('Restart to apply update?', warning, [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart', onPress: applyReload },
        ]);

        return;
      }

      applyReload();

      return;
    }

    if (row.action === 'check') {
      void checkNow();
    }
  };

  if (row.action === 'hidden') {
    return null;
  }

  return (
    <RegisterRow
      title={row.title}
      detail={row.detail}
      caption={row.caption}
      trailing={row.action === 'busy' ? <ActivityIndicator size="small" color={colors.muted} /> : undefined}
      onPress={row.disabled ? undefined : handlePress}
    />
  );
}

export function PosAppUpdateRow() {
  const { cart, pendingCredit } = usePos();

  return <AppUpdateRow cartCount={cartItemCount(cart)} hasPendingCredit={Boolean(pendingCredit)} />;
}
