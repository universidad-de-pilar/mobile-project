import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type CheckboxProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

/** Casilla de selección múltiple del backoffice (reemplaza a las pastillas en formularios). */
export function Checkbox({ label, checked, onChange, disabled = false }: CheckboxProps) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      {...focusProps}
      style={[styles.row, disabled && styles.disabled, ringStyle]}
    >
      <View style={[styles.box, checked && styles.boxChecked]}>
        {checked ? <Ionicons name="checkmark" size={14} color={Colors.surface} /> : null}
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: Layout.minTouchTarget - 8, paddingRight: Spacing.sm },
  disabled: { opacity: 0.55 },
  box: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: Colors.muted,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  label: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
});
