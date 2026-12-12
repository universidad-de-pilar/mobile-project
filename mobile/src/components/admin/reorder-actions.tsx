import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/admin/icon-button';

type ReorderActionsProps = {
  /** Qué se mueve, para las etiquetas accesibles: "Subir {label}", "Bajar {label}", "Quitar {label}". */
  label: string;
  /** Etiqueta completa de quitar cuando no sigue el patrón (p. ej. "Quitar X de la categoría Y"). */
  removeLabel?: string;
  isFirst: boolean;
  isLast: boolean;
  disabled?: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** Sin handler no se muestra el botón de quitar. */
  onRemove?: () => void;
  removeIcon?: 'close' | 'trash-outline';
};

/** Flechas de orden y quitar de una fila (botones de 44 px). */
export function ReorderActions({
  label,
  removeLabel,
  isFirst,
  isLast,
  disabled = false,
  onMoveUp,
  onMoveDown,
  onRemove,
  removeIcon = 'close',
}: ReorderActionsProps) {
  return (
    <View style={styles.actions}>
      <IconButton icon="chevron-up" label={`Subir ${label}`} disabled={disabled || isFirst} onPress={onMoveUp} />
      <IconButton icon="chevron-down" label={`Bajar ${label}`} disabled={disabled || isLast} onPress={onMoveDown} />
      {onRemove ? (
        <IconButton icon={removeIcon} label={removeLabel ?? `Quitar ${label}`} disabled={disabled} onPress={onRemove} />
      ) : null}
    </View>
  );
}

/** Ancho de las tres acciones (3 × 44 + 2 × 2), para alinear encabezados de columna. */
export const REORDER_ACTIONS_WIDTH = 136;

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
