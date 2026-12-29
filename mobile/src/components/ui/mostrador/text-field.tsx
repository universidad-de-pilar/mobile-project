import { useId, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';

import { Radius, Spacing } from './tokens';

type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label?: string;
  error?: string;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

export function TextField({
  label,
  error,
  containerStyle,
  inputStyle,
  editable = true,
  accessibilityLabel,
  onFocus,
  onBlur,
  ...inputProps
}: TextFieldProps) {
  const { colors, fonts } = useCatalogTokens();
  const [focused, setFocused] = useState(false);
  const errorId = useId();
  const webErrorProps =
    Platform.OS === 'web' && error
      ? ({ 'aria-invalid': true, 'aria-describedby': errorId } as unknown as Partial<TextInputProps>)
      : null;
  return (
    <View style={[styles.container, containerStyle]}>
      {label ? <Text style={[styles.label, { color: colors.muted, fontFamily: fonts.medium }]}>{label}</Text> : null}

      <TextInput
        {...inputProps}
        {...webErrorProps}
        editable={editable}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        accessibilityLabel={accessibilityLabel ?? label ?? inputProps.placeholder}
        accessibilityState={{ disabled: !editable }}
        placeholderTextColor={colors.muted}
        style={[
          styles.input,
          { borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontFamily: fonts.body },
          focused && { borderColor: colors.accent },
          Boolean(error) && { borderColor: colors.danger },
          // Deshabilitado: mismo look actual (fondo bg + opacidad plana).
          !editable && { backgroundColor: colors.bg, opacity: 0.65 },
          inputStyle,
        ]}
      />

      {error ? (
        <Text id={errorId} accessibilityRole="alert" style={[styles.error, { color: colors.danger, fontFamily: fonts.body }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', gap: 6 },
  label: {
    fontSize: 13,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    fontSize: 16,
  },
  error: {
    fontSize: 12,
  },
});
