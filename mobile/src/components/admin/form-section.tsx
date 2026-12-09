import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type FormSectionProps = {
  title: string;
  description?: string;
  /** Pantalla ancha: título a la izquierda y campos a la derecha. */
  wide: boolean;
  children: ReactNode;
};

/** Bloque de un formulario de página completa (producto, ajustes). */
export function FormSection({ title, description, wide, children }: FormSectionProps) {
  return (
    <View style={wide ? styles.sectionWide : styles.section}>
      <View style={wide ? styles.introWide : styles.intro}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <View style={[styles.card, wide && styles.cardWide]}>{children}</View>
    </View>
  );
}

/** Fila de interruptor dentro de una sección: etiqueta y ayuda a la izquierda, control a la derecha. */
export function SwitchRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={styles.switchLabel}>{label}</Text>
        {hint ? <Text style={styles.description}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

type SaveBarProps = {
  /** Mensaje a la izquierda: error o confirmación. */
  message?: string | null;
  tone?: 'error' | 'success';
  /** Ancho máximo de la página (p. ej. `Layout.page.form`): centra la barra y alinea los botones con ella. */
  maxWidth?: number;
  children: ReactNode;
};

/** Barra fija al pie con las acciones del formulario alineadas a la derecha. */
export function SaveBar({ message, tone = 'error', maxWidth, children }: SaveBarProps) {
  return (
    <View style={styles.bar}>
      <View
        style={[
          styles.barInner,
          maxWidth !== undefined && { maxWidth: maxWidth - Layout.screenPadding * 2, alignSelf: 'center' },
        ]}
      >
        {message ? (
          <Text accessibilityRole="alert" style={[styles.message, tone === 'success' ? styles.success : styles.error]}>
            {message}
          </Text>
        ) : (
          <View style={styles.spacer} />
        )}
        <View style={styles.actions}>{children}</View>
      </View>
    </View>
  );
}

// Ancho máximo del formulario en pantalla ancha; la barra usa el mismo para alinear los botones.
const FORM_MAX = 960;

export const formContent = { padding: Layout.screenPadding, gap: Spacing.xl, width: '100%', maxWidth: FORM_MAX } as const;

const styles = StyleSheet.create({
  section: { gap: Spacing.sm },
  sectionWide: { flexDirection: 'row', gap: Spacing.xl, alignItems: 'flex-start' },
  intro: { gap: 2 },
  introWide: { width: 260, gap: 4, paddingTop: Spacing.xs },
  title: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  description: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 18 },
  card: {
    padding: Spacing.lg,
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  cardWide: { flex: 1, minWidth: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.lg },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  bar: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Layout.screenPadding,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  barInner: { width: '100%', maxWidth: FORM_MAX - Layout.screenPadding * 2, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  spacer: { flex: 1 },
  message: { flex: 1, minWidth: 200, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger },
  success: { color: Colors.success },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginLeft: 'auto' },
});
