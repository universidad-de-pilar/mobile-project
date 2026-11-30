import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useCatalogTokens, type CatalogColors } from '@/context/CatalogThemeContext';

import { useFocusRing } from './focus-ring';
import { Layout, Radius, Spacing, Typography } from './tokens';

type ButtonVariant = 'primary' | 'secondary' | 'whatsapp' | 'danger' | 'ghost' | 'ghostDanger';

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** `compact`: botón del backoffice (esquinas rectas, texto chico). */
  size?: 'md' | 'sm' | 'compact';
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
};

// Colores por variante: themed dentro del catálogo, tokens actuales afuera.
const variantsFor = (colors: CatalogColors) =>
  ({
    primary: { background: colors.cta, foreground: colors.onCta },
    secondary: { background: colors.surface, foreground: colors.ink },
    whatsapp: { background: colors.whatsapp, foreground: colors.surface },
    danger: { background: colors.danger, foreground: colors.surface },
    ghost: { background: 'transparent', foreground: colors.accent },
    ghostDanger: { background: 'transparent', foreground: colors.danger },
  }) as const;

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  textStyle,
  accessibilityLabel,
}: ButtonProps) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const isDisabled = disabled || loading;
  const { focusProps, ringStyle } = useFocusRing(colors.accent);
  // Deshabilitado: color plano en lugar de opacidad para mantener el contraste del texto.
  const transparent = variant === 'ghost' || variant === 'ghostDanger';
  const { background, foreground } = isDisabled
    ? { background: transparent ? 'transparent' : colors.border, foreground: colors.muted }
    : variantsFor(colors)[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.button,
        // El compact del backoffice no es temático: conserva su radio de 8.
        { backgroundColor: background, borderRadius: size === 'compact' ? Radius.sm : shapes.button },
        size === 'sm' && styles.small,
        size === 'compact' && styles.compact,
        variant === 'secondary' && [styles.outlined, { borderColor: colors.border }],
        fullWidth && styles.fullWidth,
        ringStyle,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <>
          {variant === 'whatsapp' ? <Ionicons name="logo-whatsapp" size={20} color={foreground} /> : null}
          <Text style={[styles.text, size === 'compact' && styles.compactText, { color: foreground, fontFamily: fonts.bold }, textStyle]}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  outlined: { borderWidth: 1 },
  small: { minHeight: 44, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  // En nativo se mantiene el mínimo táctil de 44.
  compact: { minHeight: Platform.OS === 'web' ? 40 : Layout.minTouchTarget, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  compactText: { fontSize: Typography.body },
  fullWidth: { width: '100%' },
  pressed: { opacity: 0.85 },
  text: {
    fontSize: Typography.regular,
    textAlign: 'center',
  },
});
