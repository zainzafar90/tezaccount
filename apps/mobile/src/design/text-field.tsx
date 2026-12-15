import type { Ref } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { colors, radius, space, TOUCH_MIN } from './tokens';

interface TextFieldProps extends TextInputProps {
  label: string;
  inputRef?: Ref<TextInputInstance>;
}

export function TextField({ label, style, inputRef, ...input }: TextFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput ref={inputRef} placeholderTextColor={colors.disabled} style={[styles.input, style]} {...input} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs + 2 },
  label: { fontSize: 14, fontWeight: '600', color: colors.subtle },
  input: {
    minHeight: TOUCH_MIN,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontSize: 16,
    color: colors.text,
  },
});
