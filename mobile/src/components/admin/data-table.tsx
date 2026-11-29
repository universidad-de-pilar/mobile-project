import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

/** Contenedor de tabla: las filas van como hijos, después de `TableHeader`. */
export function TableFrame({ children }: { children: ReactNode }) {
  return <View style={styles.frame}>{children}</View>;
}

/** Fila de encabezado; usa el mismo padding y gap que las filas para alinear columnas. */
export function TableHeader({ children }: { children: ReactNode }) {
  return <View style={styles.header}>{children}</View>;
}

export function HeaderCell({ children, style, align }: { children?: ReactNode; style?: StyleProp<TextStyle>; align?: 'right' }) {
  return <Text style={[styles.cell, align === 'right' && styles.right, style]}>{children}</Text>;
}

export const TABLE_ROW_PADDING = { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg } as const;

const styles = StyleSheet.create({
  frame: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    ...TABLE_ROW_PADDING,
    backgroundColor: Colors.subtle,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  cell: { color: Colors.muted, fontFamily: Fonts.bold, fontSize: Typography.small },
  right: { textAlign: 'right' },
});
