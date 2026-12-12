import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type RowCardProps = {
  leading?: ReactNode;
  children: ReactNode;
  trailing?: ReactNode;
  /** Borde izquierdo de 3 px: gris (`muted`), tinta (`strong`) o transparente (`none`). */
  accent?: 'muted' | 'strong' | 'none';
  /**
   * `surface`: fila blanca con borde (producto, opción). `subtle`: tarjeta de lista sin borde
   * y con más aire (categoría en un maestro); elegida pasa a blanca.
   */
  tone?: 'surface' | 'subtle';
  onPress?: () => void;
  accessibilityLabel?: string;
  selected?: boolean;
};

/** Fila de una lista editable: alto mínimo 60, contenido en fila y borde izquierdo de acento. */
export function RowCard({
  leading,
  children,
  trailing,
  accent = 'muted',
  tone = 'surface',
  onPress,
  accessibilityLabel,
  selected,
}: RowCardProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const base = [
    styles.row,
    tone === 'surface' ? styles.surface : styles.subtle,
    accent === 'strong' ? styles.strong : accent === 'none' ? styles.none : styles.muted,
    selected && styles.selected,
  ];
  const content = (
    <>
      {leading}
      {children}
      {trailing}
    </>
  );
  if (!onPress) return <View style={base}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      // RNW 0.21 no traduce accessibilityState.selected a aria-selected.
      aria-selected={selected}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [
        ...base,
        hovered && !selected && (tone === 'surface' ? styles.surfaceHover : styles.subtleHover),
        ringStyle,
      ]}
    >
      {content}
    </Pressable>
  );
}

/** Número de posición de la fila, alineado a la derecha. */
export function RowPosition({ n }: { n: number }) {
  return <Text style={styles.position}>{n}</Text>;
}

/** Título y subtítulo de la fila; ocupa el ancho libre y se corta en una línea. */
export function RowText({
  title,
  subtitle,
  titleLines = 1,
  strong = false,
}: {
  title: string;
  subtitle?: string;
  titleLines?: number;
  /** Título en negrita (p. ej. categoría en un maestro). */
  strong?: boolean;
}) {
  return (
    <View style={styles.text}>
      <Text numberOfLines={titleLines} style={[styles.title, strong && styles.titleStrong]}>{title}</Text>
      {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, borderRadius: Radius.sm, borderLeftWidth: 3 },
  surface: {
    gap: Spacing.sm,
    paddingLeft: Spacing.sm,
    paddingRight: Spacing.xs,
    paddingVertical: Spacing.xs,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: Colors.border,
  },
  subtle: {
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.subtle,
  },
  muted: { borderLeftColor: Colors.border },
  strong: { borderLeftColor: Colors.ink },
  none: { borderLeftColor: 'transparent' },
  selected: { backgroundColor: Colors.surface },
  surfaceHover: { backgroundColor: Colors.subtle },
  subtleHover: { backgroundColor: Colors.border },
  position: { width: 20, color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  titleStrong: { fontFamily: Fonts.bold },
  subtitle: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
