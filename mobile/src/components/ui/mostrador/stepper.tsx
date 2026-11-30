import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';

import { clamp } from './clamp';
import { Layout, Radius } from './tokens';

type StepperProps = {
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  /** Accessibility label of the minus button when it removes the item (value at 1). */
  removeLabel?: string;
  /** Nombre del ítem: los botones dicen "Agregar uno de {itemLabel}" / "Quitar uno de {itemLabel}". */
  itemLabel?: string;
  /** `neutral`: versión compacta y sin color de marca, para el backoffice. */
  tone?: 'brand' | 'neutral';
};

const CIRCLE = 40;
const SQUARE = 32;

export function Stepper({ value, min = 0, max = 99, onChange, removeLabel, itemLabel, tone = 'brand' }: StepperProps) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const neutral = tone === 'neutral';
  return (
    <View
      style={[
        styles.pill,
        { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: shapes.stepper },
        neutral && styles.box,
      ]}
    >
      <StepButton
        label={value <= 1 && removeLabel ? removeLabel : itemLabel ? `Quitar uno de ${itemLabel}` : 'Quitar uno'}
        icon="remove"
        neutral={neutral}
        disabled={value <= min}
        colors={colors}
        radius={shapes.stepper}
        onPress={() => onChange(clamp(value - 1, min, max))}
      />
      <Text
        accessibilityLabel={`Cantidad ${value}`}
        style={[styles.value, neutral && styles.valueNeutral, { color: colors.ink, fontFamily: fonts.bold }]}
      >
        {value}
      </Text>
      <StepButton
        label={itemLabel ? `Agregar uno de ${itemLabel}` : 'Agregar uno'}
        icon="add"
        primary={!neutral}
        neutral={neutral}
        disabled={value >= max}
        colors={colors}
        radius={shapes.stepper}
        onPress={() => onChange(clamp(value + 1, min, max))}
      />
    </View>
  );
}

type StepButtonProps = {
  label: string;
  icon: 'add' | 'remove';
  primary?: boolean;
  neutral?: boolean;
  disabled: boolean;
  colors: ReturnType<typeof useCatalogTokens>['colors'];
  /** Radio temático del botón de 40 dp (el neutro del backoffice conserva el suyo). */
  radius: number;
  onPress: () => void;
};

function StepButton({ label, icon, primary = false, neutral = false, disabled, colors, radius, onPress }: StepButtonProps) {
  const size = neutral ? SQUARE : CIRCLE;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={(Layout.minTouchTarget - size) / 2}
      style={[
        styles.button,
        neutral
          ? [styles.buttonNeutral, { backgroundColor: colors.subtle }]
          : primary
            ? { backgroundColor: colors.accent, borderRadius: radius }
            : { backgroundColor: colors.bg, borderRadius: radius },
        disabled && styles.disabled,
      ]}
    >
      <Ionicons name={icon} size={neutral ? 16 : 18} color={primary ? colors.surface : colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 4,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  box: { padding: 2, gap: 2, borderRadius: Radius.sm },
  button: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonNeutral: { width: SQUARE, height: SQUARE, borderRadius: 6 },
  disabled: { opacity: 0.4 },
  value: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 16,
  },
  valueNeutral: { minWidth: 28, fontSize: 14, fontVariant: ['tabular-nums'] },
});
