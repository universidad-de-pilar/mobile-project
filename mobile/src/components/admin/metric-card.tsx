import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { formatDelta } from '@/lib/metrics-rules';

type MetricCardProps = {
  title: string;
  value: string;
  /** Variación relativa contra el período anterior; null si no hay con qué comparar. */
  delta?: number | null;
  /** En cancelación y tiempo de entrega, subir es malo. */
  inverse?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Tarjeta de un total del período, con la variación contra el período anterior. */
export function MetricCard({ title, value, delta, inverse = false, style }: MetricCardProps) {
  const up = delta !== null && delta !== undefined && delta > 0;
  const good = delta === null || delta === undefined || delta === 0 ? null : up !== inverse;
  const tone = good === null ? Colors.muted : good ? Colors.success : Colors.danger;

  return (
    <View style={[styles.card, style]}>
      <Text style={styles.title}>{title}</Text>
      <Text numberOfLines={1} style={styles.value}>{value}</Text>
      {/* Sin delta no hay comparación que mostrar (métricas de plataforma). */}
      {delta === undefined ? null : (
        <View style={styles.footer}>
          {delta === null ? (
            <>
              <Text style={styles.missing}>—</Text>
              <Text style={styles.caption}>sin base de comparación</Text>
            </>
          ) : (
            <>
              <Ionicons name={up ? 'arrow-up' : delta < 0 ? 'arrow-down' : 'remove'} size={12} color={tone} />
              <Text style={[styles.delta, { color: tone }]}>{formatDelta(delta)}</Text>
              <Text style={styles.caption}>vs. anterior</Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexGrow: 1,
    flexBasis: 150,
    minWidth: 150,
    gap: Spacing.xs,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  title: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption },
  value: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.heading, letterSpacing: -0.4 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs },
  delta: { fontFamily: Fonts.bold, fontSize: Typography.small, fontVariant: ['tabular-nums'] },
  missing: { color: Colors.muted, fontFamily: Fonts.bold, fontSize: Typography.small },
  caption: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.micro },
});
