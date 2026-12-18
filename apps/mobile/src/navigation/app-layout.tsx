import { useNetworkState } from 'expo-network';
import { Stack } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { accessFor, registerScope } from '../features/auth/permissions';
import { useSessionQuery } from '../features/auth/use-session';
import { WorkspaceProvider, type Workspace } from '../features/auth/workspace-context';
import { PosProvider } from '../features/pos/pos-provider';
import { SyncStatusProvider } from '../design/sync-status';

const modal = { presentation: 'modal' } as const;

function AppStack({ access }: { access: ReturnType<typeof accessFor> }) {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Protected guard={access.pos}>
        <Stack.Screen name="checkout" options={modal} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={access.customers && access.khata}>
        <Stack.Screen name="customer-detail" />
        <Stack.Screen name="customer-statement" />
      </Stack.Protected>
      <Stack.Protected guard={access.newCustomer}>
        <Stack.Screen name="new-customer" options={modal} />
      </Stack.Protected>
      <Stack.Protected guard={access.editCustomer}>
        <Stack.Screen name="edit-customer" options={modal} />
      </Stack.Protected>
      <Stack.Protected guard={access.invoices || access.salesCredits}>
        <Stack.Screen name="invoice-detail" />
      </Stack.Protected>
      <Stack.Protected guard={access.receipts}>
        <Stack.Screen name="receipt-detail" />
      </Stack.Protected>
      <Stack.Protected guard={access.newInvoice}>
        <Stack.Screen name="new-invoice" options={modal} />
      </Stack.Protected>
      <Stack.Protected guard={access.receive && (access.invoices || (access.customers && access.khata))}>
        <Stack.Screen name="receive-payment" options={modal} />
      </Stack.Protected>
      <Stack.Protected guard={access.priceLists}>
        <Stack.Screen name="price-lists" />
        <Stack.Screen name="price-list-detail" />
      </Stack.Protected>
      <Stack.Protected guard={access.suppliers}>
        <Stack.Screen name="suppliers" />
      </Stack.Protected>
      <Stack.Protected guard={access.suppliers && access.cost}>
        <Stack.Screen name="supplier-detail" />
      </Stack.Protected>
      <Stack.Protected guard={access.newSupplier}>
        <Stack.Screen name="new-supplier" options={modal} />
      </Stack.Protected>
      <Stack.Protected guard={access.bills || access.payments}>
        <Stack.Screen name="purchases" />
      </Stack.Protected>
      <Stack.Protected guard={access.bills || access.supplierCredits}>
        <Stack.Screen name="supplier-bill-detail" />
      </Stack.Protected>
      <Stack.Protected guard={access.payments}>
        <Stack.Screen name="supplier-payment-detail" />
      </Stack.Protected>
    </Stack>
  );
}

export function AppLayout() {
  const { data, dataUpdatedAt, refetch } = useSessionQuery();
  const network = useNetworkState();
  const ready = data?.status === 'ready' ? data : null;
  const connected = network.isConnected ?? !ready?.offline;
  const online = connected && network.isInternetReachable !== false;
  const sessionVerified = dataUpdatedAt > 0;
  const workspace = useMemo<Workspace | null>(() => {
    if (!ready) {
      return null;
    }

    const { organization, session } = ready;

    return { organization, session, scope: registerScope(session), userName: session.user.name, offline: !online, online };
  }, [ready, online]);

  useEffect(() => {
    if (ready?.offline && online) {
      void refetch();
    }
  }, [ready?.offline, online, refetch]);

  if (!workspace) {
    return null;
  }

  const access = accessFor(workspace.session);
  const stack = <AppStack access={access} />;

  return (
    <WorkspaceProvider value={workspace}>
      <SyncStatusProvider online={online}>
        {access.pos ? (
          <PosProvider key={workspace.organization.id} organizationId={workspace.organization.id} autoSync={sessionVerified && !ready?.offline}>
            {stack}
          </PosProvider>
        ) : stack}
      </SyncStatusProvider>
    </WorkspaceProvider>
  );
}
