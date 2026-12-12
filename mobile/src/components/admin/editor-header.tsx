import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/admin/page-header';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type EditorHeaderProps = {
  /** Estado a la izquierda: resumen, "Guardando..." o "Guardado". */
  summary?: string;
  /** Hay cambios sin guardar: aviso neutro antes de las acciones (no se anuncia como alerta). */
  dirty?: boolean;
  dirtyLabel?: string;
  error?: string | null;
  success?: string | null;
  /** Aviso persistente debajo (p. ej. a cuántos productos afecta el cambio). */
  notice?: ReactNode;
  /** Acciones a la derecha (Cancelar, Guardar...). */
  children?: ReactNode;
};

/** Encabezado fijo de un editor de página completa: estado, cambios sin guardar y acciones. */
export function EditorHeader({
  summary,
  dirty = false,
  dirtyLabel = 'Cambios sin guardar',
  error,
  success,
  notice,
  children,
}: EditorHeaderProps) {
  const actions =
    dirty || children ? (
      <>
        {dirty ? <Text style={styles.dirty}>{dirtyLabel}</Text> : null}
        {children}
      </>
    ) : null;
  return (
    <View style={styles.header}>
      <PageHeader summary={summary}>{actions}</PageHeader>
      {error ? (
        <View style={styles.errorBox}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        </View>
      ) : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {notice ?? null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: Layout.screenPadding, paddingBottom: Spacing.sm, gap: Spacing.sm },
  dirty: { alignSelf: 'center', color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  errorBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
  success: { color: Colors.success, fontFamily: Fonts.medium, fontSize: Typography.caption },
});
