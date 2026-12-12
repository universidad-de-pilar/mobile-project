import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type CollapsibleHeaderProps = {
  /**
   * `card`: encabezado dentro de una tarjeta (precio, slot de combo): título en negrita y,
   * si hay `detail`, el detalle ocupa el resto en una línea. `bar`: barra de 44 px
   * (categorías de un menú): el título ocupa el resto y el detalle queda al final.
   */
  variant: 'card' | 'bar';
  expanded: boolean;
  onToggle: () => void;
  title: string;
  /** Líneas máximas del título; sin valor, el título no se corta. */
  titleLines?: number;
  /** Texto secundario: resumen (`card`) o contador (`bar`). */
  detail?: string;
  accessibilityLabel: string;
  /** Estilo extra del área tocable (p. ej. fondo o `flex: 1` dentro de una fila con acciones). */
  style?: StyleProp<ViewStyle>;
};

/** Encabezado plegable del backoffice: flecha, título y detalle opcional. */
export function CollapsibleHeader({
  variant,
  expanded,
  onToggle,
  title,
  titleLines,
  detail,
  accessibilityLabel,
  style,
}: CollapsibleHeaderProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const card = variant === 'card';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ expanded }}
      // RNW 0.21 no traduce accessibilityState.expanded a aria-expanded.
      aria-expanded={expanded}
      onPress={onToggle}
      {...focusProps}
      style={({ hovered }) => [
        card ? styles.card : styles.bar,
        style,
        hovered && (card ? styles.cardHover : styles.barHover),
        ringStyle,
      ]}
    >
      <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={Colors.muted} />
      <Text
        numberOfLines={titleLines}
        style={card ? [styles.cardTitle, detail === undefined && styles.fill] : styles.barTitle}
      >
        {title}
      </Text>
      {detail !== undefined ? (
        <Text numberOfLines={1} style={[styles.detail, card ? styles.fill : styles.keep]}>
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 36,
    marginLeft: -Spacing.xs,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.sm,
  },
  cardHover: { backgroundColor: Colors.subtle },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
  },
  barHover: { backgroundColor: Colors.border },
  cardTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  barTitle: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  fill: { flex: 1, minWidth: 0 },
  // El contador no se achica ni se parte: el título es el que se corta.
  keep: { flexShrink: 0 },
  detail: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
