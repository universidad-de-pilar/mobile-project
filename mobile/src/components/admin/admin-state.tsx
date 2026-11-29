import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';

type AdminStateProps = {
  type: 'loading' | 'empty' | 'error';
  title?: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
};

const SKELETON_ROWS = 5;

/**
 * Estados de carga, vacío y error del backoffice.
 * Misma interfaz que FeedbackState, que queda para la app del cliente.
 */
export function AdminState({ type, title, message, actionLabel, onAction }: AdminStateProps) {
  if (type === 'loading') {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel={title ?? 'Cargando'} style={styles.skeleton}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <SkeletonRow key={i} last={i === SKELETON_ROWS - 1} />
        ))}
      </View>
    );
  }

  const isError = type === 'error';
  return (
    <View accessibilityRole="summary" style={styles.panel}>
      <Ionicons name={isError ? 'alert-circle-outline' : 'file-tray-outline'} size={22} color={isError ? Colors.danger : Colors.muted} />
      <View style={styles.text}>
        <Text style={styles.title}>{title ?? (isError ? 'Ocurrió un error' : 'No hay contenido')}</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
      {actionLabel && onAction ? <Button title={actionLabel} variant="secondary" size="compact" onPress={onAction} /> : null}
    </View>
  );
}

function SkeletonRow({ last }: { last: boolean }) {
  const [opacity] = useState(() => new Animated.Value(0.5));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <Animated.View style={[styles.block, styles.thumb, { opacity }]} />
      <Animated.View style={[styles.block, styles.lineLong, { opacity }]} />
      <Animated.View style={[styles.block, styles.lineShort, { opacity }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, height: 56, paddingHorizontal: Spacing.lg },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  block: { backgroundColor: Colors.border, borderRadius: 4 },
  thumb: { width: 32, height: 32, borderRadius: 6 },
  lineLong: { flex: 1, maxWidth: 280, height: 12 },
  lineShort: { width: 72, height: 12, marginLeft: 'auto' },
  panel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  text: { flex: 1, minWidth: 200, gap: 2 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  message: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
