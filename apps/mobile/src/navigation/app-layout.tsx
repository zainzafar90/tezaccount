import { Stack } from 'expo-router';
import { useMemo } from 'react';
import { useSessionQuery } from '../features/auth/use-session';
import { WorkspaceProvider, type Workspace } from '../features/auth/workspace-context';
import { PosProvider } from '../features/pos/pos-provider';

export function AppLayout() {
  const { data } = useSessionQuery();
  const ready = data?.status === 'ready' ? data : null;
  const workspace = useMemo<Workspace | null>(
    () => (ready ? { organization: ready.organization, userName: ready.session.user.name, offline: ready.offline } : null),
    [ready]
  );

  if (!workspace) {
    return null;
  }

  return (
    <WorkspaceProvider value={workspace}>
      <PosProvider key={workspace.organization.id} organizationId={workspace.organization.id}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="checkout" options={{ presentation: 'modal' }} />
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        </Stack>
      </PosProvider>
    </WorkspaceProvider>
  );
}
