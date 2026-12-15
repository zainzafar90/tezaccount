import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { Button } from '../../design/button';
import { Screen } from '../../design/screen';
import { TextField } from '../../design/text-field';
import { colors, font, space, typeface } from '../../design/tokens';
import { useCreateOrganization, useSignOut } from './use-session';

const MIN_NAME = 2;
const MAX_NAME = 160;

export function SetupScreen() {
  const [name, setName] = useState('');
  const create = useCreateOrganization();
  const signOut = useSignOut();
  const trimmed = name.trim();
  const canSubmit = trimmed.length >= MIN_NAME && trimmed.length <= MAX_NAME && !create.isPending;

  const submit = () => {
    if (canSubmit) {
      create.mutate(trimmed);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={font.title}>Name your business</Text>
        <Text style={font.small}>This shows on receipts. You can change it later on the web.</Text>
        <TextField label="Business name" value={name} onChangeText={setName} maxLength={MAX_NAME} returnKeyType="done" onSubmitEditing={submit} autoFocus />
        {create.error ? <Text accessibilityRole="alert" style={styles.error}>{create.error.message}</Text> : null}
        <Button label="Create organization" onPress={submit} disabled={!canSubmit} busy={create.isPending} />
        <Button label="Sign out" tone="secondary" onPress={() => signOut.mutate()} busy={signOut.isPending} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, padding: space.xl, justifyContent: 'center', gap: space.lg },
  error: { ...typeface.regular, color: colors.danger, fontSize: 14 },
});
