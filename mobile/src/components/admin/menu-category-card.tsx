import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type MenuCategoryCardProps = {
  position: number;
  name: string;
  count: number;
  selected: boolean;
  /** En el celular la tarjeta abre el detalle: muestra la flecha. */
  chevron: boolean;
  onPress: () => void;
};

/** Tarjeta de una categoría en el maestro del editor de menú: posición, nombre y cantidad de productos. */
export function MenuCategoryCard({ position, name, count, selected, chevron, onPress }: MenuCategoryCardProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const noun = count === 1 ? 'producto' : 'productos';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${noun}`}
      accessibilityState={{ selected }}
      // RNW 0.21 no traduce accessibilityState.selected a aria-selected.
      aria-selected={selected}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [
        styles.card,
        selected && styles.selected,
        hovered && !selected && styles.hover,
        ringStyle,
      ]}
    >
      <Text style={styles.position}>{position}</Text>
      <View style={styles.info}>
        <Text numberOfLines={1} style={styles.name}>{name}</Text>
        <Text style={styles.meta}>{`${count} ${noun}`}</Text>
      </View>
      {chevron ? <Ionicons name="chevron-forward" size={16} color={Colors.muted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Borde izquierdo siempre de 3 px (transparente) para que elegir no corra el texto.
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    backgroundColor: Colors.subtle,
  },
  selected: { borderLeftColor: Colors.ink, backgroundColor: Colors.surface },
  hover: { backgroundColor: Colors.border },
  position: { width: 20, color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
  info: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  meta: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
