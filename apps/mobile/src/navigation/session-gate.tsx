import { Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '../design/button';
import { colors, font, space } from '../design/tokens';
import { useSessionQuery } from '../features/auth/use-session';

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

export function SessionGate() {
  const session = useSessionQuery();

  if (!session.data) {
    if (session.error) {
      return (
        <Centered>
          <Text style={font.heading}>Can’t reach TezAccount</Text>
          <Text style={[font.small, styles.message]}>{session.error.message}</Text>
          <Button label="Try again" onPress={() => void session.refetch()} busy={session.isFetching} />
        </Centered>
      );
    }

    return (
      <Centered>
        <ActivityIndicator color={colors.accent} size="large" />
      </Centered>
    );
  }

  const status = session.data.status;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={status === 'signed_out'}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'needs_org'}>
        <Stack.Screen name="setup" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl, backgroundColor: colors.bg },
  message: { textAlign: 'center' },
});
