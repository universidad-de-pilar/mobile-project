import { Children, isValidElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/components/ui/mostrador/tokens';
import { chunk } from '@/lib/layout-rules';

type FieldGridProps = {
  columns: 1 | 2 | 3;
  children: ReactNode;
};

/**
 * Campos en filas de `columns` celdas iguales; sin CSS grid para que funcione en nativo.
 * Cada hijo directo ocupa una celda: un fragment cuenta como un solo campo.
 */
export function FieldGrid({ columns, children }: FieldGridProps) {
  const fields = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.grid}>
      {chunk(fields, columns).map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((field) => (
            <View key={field.key} style={styles.cell}>
              {field}
            </View>
          ))}
          {/* Celdas vacías en la última fila para que las demás no se estiren. */}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`empty-${i}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: Spacing.md },
  row: { flexDirection: 'row', gap: Spacing.md },
  cell: { flex: 1, minWidth: 0 },
});
