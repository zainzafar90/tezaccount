import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../design/tokens';
import { accessFor } from '../features/auth/permissions';
import { useWorkspace } from '../features/auth/workspace-context';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TAB_BAR_HEIGHT = 64;
const TAB_BAR_PADDING = 4;

function tabIcon(name: IconName, selected: IconName) {
  return function TabIcon({ focused, size }: { focused: boolean; size: number }) {
    return <Ionicons name={focused ? selected : name} color={focused ? colors.accent : colors.muted} size={size} />;
  };
}

export function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { session } = useWorkspace();
  const access = accessFor(session);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarStyle: {
          height: TAB_BAR_HEIGHT + insets.bottom,
          paddingTop: TAB_BAR_PADDING,
          paddingBottom: TAB_BAR_PADDING + insets.bottom,
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline', 'home') }} />
      <Tabs.Protected guard={access.pos}>
        <Tabs.Screen name="sale" options={{ title: 'Sale', tabBarIcon: tabIcon('cart-outline', 'cart') }} />
      </Tabs.Protected>
      <Tabs.Protected guard={access.customers}>
        <Tabs.Screen name="customers" options={{ title: 'Customers', tabBarIcon: tabIcon('people-outline', 'people') }} />
      </Tabs.Protected>
      <Tabs.Protected guard={access.invoices || access.receipts}>
        <Tabs.Screen name="invoices" options={{ title: 'Invoices', tabBarIcon: tabIcon('receipt-outline', 'receipt') }} />
      </Tabs.Protected>
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: tabIcon('ellipsis-horizontal-circle-outline', 'ellipsis-horizontal-circle') }} />
    </Tabs>
  );
}
