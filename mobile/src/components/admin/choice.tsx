import { Pressable, StyleSheet, Text } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type SegmentButtonProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Altura táctil mínima; por defecto la compacta histórica, sin cambiar las pantallas existentes. */
  minHeight?: number;
};

/** Botón rectangular que se enciende y apaga (días de la semana, atajos). */
export function SegmentButton({
  label,
  selected,
  onPress,
  disabled = false,
  minHeight = Layout.minTouchTarget - 8,
}: SegmentButtonProps) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      style={[styles.segment, { minHeight }, selected && styles.segmentOn, ringStyle]}
    >
      <Text style={[styles.segmentText, selected && styles.segmentTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  segment: {
    minWidth: 40,
    paddingHorizontal: Spacing.md,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  segmentText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.caption },
  segmentTextOn: { color: Colors.surface },
});
