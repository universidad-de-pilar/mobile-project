import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { scaleBars } from '@/lib/metrics-rules';

type BarPoint = { label: string; value: number };

type BarChartProps = {
  points: BarPoint[];
  /** Etiqueta cada N barras: con 24 o 30 barras no entran todas. */
  labelEvery?: number;
  height?: number;
  accessibilityLabel: string;
};

/** Gráfico de barras con Views: sin dependencias, alturas relativas al máximo. */
export function BarChart({ points, labelEvery = 1, height = 96, accessibilityLabel }: BarChartProps) {
  const ratios = scaleBars(points.map((point) => point.value));
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const step = Math.max(1, labelEvery);

  // Cada etiqueta ocupa el ancho de `step` barras para no truncarse.
  const labels: { key: number; text: string; span: number }[] = [];
  for (let i = 0; i < points.length; i += step) {
    labels.push({ key: i, text: points[i].label, span: Math.min(step, points.length - i) });
  }

  return (
    <View style={styles.frame}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${accessibilityLabel}: ${total} ${total === 1 ? 'venta' : 'ventas'}`}
        style={[styles.bars, { height }]}
      >
        {points.map((point, i) => (
          <View key={`${point.label}-${i}`} style={styles.column}>
            <View style={[styles.bar, { height: `${(point.value > 0 ? Math.max(ratios[i], 0.02) : 0) * 100}%` }]} />
          </View>
        ))}
      </View>
      <View style={styles.labels}>
        {labels.map((label) => (
          <Text key={label.key} numberOfLines={1} style={[styles.label, { flex: label.span }]}>
            {label.text}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    padding: Spacing.md,
    paddingBottom: Spacing.sm,
    gap: Spacing.xs,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  bars: { flexDirection: 'row', alignItems: 'stretch', gap: 2 },
  column: { flex: 1, justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: Colors.primary, borderRadius: 2 },
  labels: { flexDirection: 'row', gap: 2 },
  label: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.micro, textAlign: 'center' },
});
