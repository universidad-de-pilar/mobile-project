import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type FormPanelProps = {
  title: string;
  description?: string;
  children: ReactNode;
  /** Mensaje de error general, a la izquierda de las acciones. */
  error?: string | null;
  /** Botones; la acción principal va última para quedar a la derecha. */
  actions?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Formulario en línea del backoffice: título, campos y pie con acciones alineadas a la derecha. */
export function FormPanel({ title, description, children, error, actions, style }: FormPanelProps) {
  return (
    <View style={[styles.panel, style]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <View style={styles.body}>{children}</View>
      {actions || error ? (
        <View style={styles.footer}>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : <View style={styles.spacer} />}
          {actions ? <View style={styles.actions}>{actions}</View> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Dos campos por fila en pantalla ancha; uno debajo del otro en el celular. */
export function FieldRow({ wide, children }: { wide: boolean; children: ReactNode }) {
  return <View style={wide ? styles.row : styles.column}>{children}</View>;
}

export const fieldInRow: ViewStyle = { flex: 1, width: 'auto', minWidth: 0 };

const styles = StyleSheet.create({
  panel: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm },
  head: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, gap: 2 },
  title: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  description: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  body: { padding: Spacing.lg, gap: Spacing.md },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.subtle,
    borderBottomLeftRadius: Radius.sm,
    borderBottomRightRadius: Radius.sm,
  },
  spacer: { flex: 1 },
  error: { flex: 1, minWidth: 200, color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginLeft: 'auto' },
  row: { flexDirection: 'row', gap: Spacing.md },
  column: { gap: Spacing.md },
});
