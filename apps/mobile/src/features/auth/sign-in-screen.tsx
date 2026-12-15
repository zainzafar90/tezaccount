import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { Button } from '../../design/button';
import { Screen } from '../../design/screen';
import { TextField } from '../../design/text-field';
import { colors, font, space } from '../../design/tokens';
import { useSignIn } from './use-session';

export function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
        <View style={styles.brand}>
          <Text style={styles.logo}>TezAccount</Text>
          <Text style={font.small}>Sell, scan and keep your khata from your phone.</Text>
        </View>
        <View style={styles.form}>
          <TextField
            label="Email"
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
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          {signIn.error ? <Text accessibilityRole="alert" style={styles.error}>{signIn.error.message}</Text> : null}
          <Button label="Sign in" onPress={submit} disabled={!canSubmit} busy={signIn.isPending} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: space.xl, justifyContent: 'center', gap: space.xl + space.sm },
  brand: { gap: space.xs },
  logo: { fontSize: 30, fontWeight: '800', color: colors.accent },
  form: { gap: space.lg },
  error: { color: colors.danger, fontSize: 14 },
});
