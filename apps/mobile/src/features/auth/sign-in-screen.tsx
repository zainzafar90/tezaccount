import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { Brand } from '../../design/brand';
import { Notice } from '../../design/screen-state';
import { Button, IconButton } from '../../design/button';
import { Screen } from '../../design/screen';
import { TextField } from '../../design/text-field';
import { colors, font, space } from '../../design/tokens';
import { useSignIn } from './use-session';

export function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const signIn = useSignIn();
  const canSubmit = email.includes('@') && password.length > 0 && !signIn.isPending;

  const submit = () => {
    if (canSubmit) {
      signIn.mutate({ email, password });
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Brand />
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={font.title}>Sign in to your shop</Text>
          <Text style={styles.detail}>Use your TezAccount email and password.</Text>
        </View>
        <View style={styles.form}>
          <TextField
            label="Email"
            icon="mail-outline"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <TextField
            inputRef={passwordRef}
            label="Password"
            value={password}
            onChangeText={setPassword}
            icon="lock-closed-outline"
            secureTextEntry={!visible}
            trailing={
              <IconButton
                icon={visible ? 'eye-off-outline' : 'eye-outline'}
                label={visible ? 'Hide password' : 'Show password'}
                onPress={() => setVisible(!visible)}
              />
            }
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          {signIn.error ? <Notice message={signIn.error.message} /> : null}
          <Button label="Sign in" onPress={submit} disabled={!canSubmit} busy={signIn.isPending} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, width: '100%', maxWidth: 420, alignSelf: 'center', padding: space.xl, justifyContent: 'center', gap: space.xxl },
  intro: { gap: space.sm },
  detail: { ...font.body, color: colors.muted },
  form: { gap: space.lg },
});
