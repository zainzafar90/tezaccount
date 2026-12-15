import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { colors, FIELD_HEIGHT, font, radius, space, TOUCH_MIN, typeface } from './tokens';

interface TextFieldProps extends TextInputProps {
  label: string;
  hideLabel?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
  trailing?: ReactNode;
  inputRef?: Ref<TextInputInstance>;
}

export function TextField({ label, hideLabel, icon, trailing, style, inputRef, onFocus, onBlur, ...input }: TextFieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      {hideLabel ? null : <Text style={styles.label}>{label}</Text>}
      <View style={[styles.frame, hideLabel && styles.filled, focused && styles.focus]}>
        {icon ? <Ionicons name={icon} size={16} color={focused ? colors.accent : colors.muted} /> : null}
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          style={[styles.input, !hideLabel && styles.tall, style]}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...input}
        />
        {trailing}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { ...font.label },
  frame: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
  },
  filled: { minHeight: FIELD_HEIGHT, backgroundColor: colors.bg },
  focus: { borderColor: colors.accent, backgroundColor: colors.bg },
  input: { ...typeface.regular, flex: 1, minWidth: 0, minHeight: FIELD_HEIGHT, paddingRight: space.sm, fontSize: 15, color: colors.text },
  tall: { minHeight: TOUCH_MIN },
});
