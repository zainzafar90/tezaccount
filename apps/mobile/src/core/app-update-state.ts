export interface OtaStatusInput {
  enabled: boolean;
  online: boolean;
  channel?: string | null;
  isChecking: boolean;
  isDownloading: boolean;
  isUpdatePending: boolean;
  isRestarting: boolean;
  manualBusy: boolean;
}

export interface OtaRowModel {
  action: 'hidden' | 'check' | 'restart' | 'busy';
  title: string;
  detail: string;
  caption?: string;
  disabled: boolean;
}

export function describeOtaUpdate(input: OtaStatusInput): OtaRowModel {
  if (!input.enabled) {
    return { action: 'hidden', title: '', detail: '', disabled: true };
  }

  if (input.isRestarting) {
    return { action: 'busy', title: 'Restarting app…', detail: 'Applying the downloaded update.', disabled: true };
  }

  if (input.isDownloading) {
    return { action: 'busy', title: 'Downloading update…', detail: 'Applies when you restart the app.', disabled: true };
  }

  if (input.isUpdatePending) {
    return {
      action: 'restart',
      title: 'Update ready',
      detail: 'Restart to apply the latest update.',
      caption: 'Restart',
      disabled: false,
    };
  }

  if (input.isChecking || input.manualBusy) {
    return { action: 'busy', title: 'Checking for updates…', detail: 'Looking for a newer release.', disabled: true };
  }

  const channel = input.channel?.trim();
  let detail = 'Connect to the internet to check';

  if (input.online) {
    detail = channel ? `Channel: ${channel}` : 'Check for the latest update';
  }

  return {
    action: 'check',
    title: 'App updates',
    detail,
    caption: 'Check',
    disabled: !input.online,
  };
}

export function otaRestartWarning(params: {
  cartCount: number;
  hasPendingCredit: boolean;
}): string | null {
  if (params.hasPendingCredit && params.cartCount > 0) {
    return 'Restarting clears the current POS cart. Your pending credit sale stays saved on this phone.';
  }

  if (params.hasPendingCredit) {
    return 'A credit sale is still waiting to confirm. It stays saved on this phone so you can retry after restarting.';
  }

  if (params.cartCount > 0) {
    return 'Restarting clears the items currently in your POS cart.';
  }

  return null;
}
