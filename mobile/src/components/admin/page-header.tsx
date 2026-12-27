import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Spacing, Typography } from '@/components/ui/mostrador/tokens';

/** Línea superior de una pantalla del backoffice: resumen a la izquierda, acciones a la derecha. */
export function PageHeader({ summary, children }: { summary?: string; children?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Text style={styles.summary}>{summary ?? ''}</Text>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, minHeight: 40 },
  summary: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.body },
  // Si las acciones no entran ni solas en su línea, los botones bajan en vez de desbordar.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, flexShrink: 1, maxWidth: '100%' },
});
