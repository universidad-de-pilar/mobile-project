import { Pressable, StyleSheet, Text } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';

import { useFocusRing } from './focus-ring';
import { Layout, Radius, Spacing, Typography } from './tokens';

type ChipProps = {
  label: string;
  active?: boolean;
  /** Categoría fuera de horario: se ve atenuada y el label anuncia el horario. */
  availabilityLabel?: string | null;
  onPress: () => void;
};

export function Chip({ label, active = false, availabilityLabel = null, onPress }: ChipProps) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const { focusProps, ringStyle } = useFocusRing(colors.accent);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      accessibilityLabel={
        availabilityLabel ? `${label}, fuera de horario, ${availabilityLabel.toLowerCase()}` : label
      }
      onPress={onPress}
      {...focusProps}
      style={[
        styles.chip,
        { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: shapes.chip },
        active && { backgroundColor: colors.ink, borderColor: colors.ink },
        ringStyle,
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: colors.ink, fontFamily: fonts.medium },
          active && { color: colors.surface },
          availabilityLabel && !active && { color: colors.muted, fontFamily: fonts.body },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { fontSize: Typography.body },
});
