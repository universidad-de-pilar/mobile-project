import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { clamp } from './clamp';
import { Colors, Fonts, Layout, Radius } from './tokens';

type StepperProps = {
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  /** Accessibility label of the minus button when it removes the item (value at 1). */
  removeLabel?: string;
  /** `neutral`: versión compacta y sin color de marca, para el backoffice. */
  tone?: 'brand' | 'neutral';
};

const CIRCLE = 40;
const SQUARE = 32;

export function Stepper({ value, min = 0, max = 99, onChange, removeLabel, tone = 'brand' }: StepperProps) {
  const neutral = tone === 'neutral';
  return (
    <View style={[styles.pill, neutral && styles.box]}>
      <StepButton
        label={value <= 1 && removeLabel ? removeLabel : 'Quitar uno'}
        icon="remove"
        neutral={neutral}
        disabled={value <= min}
        onPress={() => onChange(clamp(value - 1, min, max))}
      />
      <Text accessibilityLabel={`Cantidad ${value}`} style={[styles.value, neutral && styles.valueNeutral]}>
        {value}
      </Text>
      <StepButton
        label="Agregar uno"
        icon="add"
        primary={!neutral}
        neutral={neutral}
        disabled={value >= max}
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
  onPress: () => void;
};

function StepButton({ label, icon, primary = false, neutral = false, disabled, onPress }: StepButtonProps) {
  const size = neutral ? SQUARE : CIRCLE;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={(Layout.minTouchTarget - size) / 2}
      style={[styles.button, neutral && styles.buttonNeutral, primary && styles.primary, disabled && styles.disabled]}
    >
      <Ionicons name={icon} size={neutral ? 16 : 18} color={primary ? Colors.surface : Colors.ink} />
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
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  box: { padding: 2, gap: 2, borderRadius: Radius.sm },
  button: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: Radius.pill,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonNeutral: { width: SQUARE, height: SQUARE, borderRadius: 6, backgroundColor: Colors.subtle },
  primary: { backgroundColor: Colors.primary },
  disabled: { opacity: 0.4 },
  value: {
    minWidth: 24,
    textAlign: 'center',
    color: Colors.ink,
    fontFamily: Fonts.bold,
    fontSize: 16,
  },
  valueNeutral: { minWidth: 28, fontSize: 14, fontVariant: ['tabular-nums'] },
});
