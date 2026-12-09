import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Layout, Radius } from '@/components/ui/mostrador/tokens';

export type IconButtonIcon = 'chevron-up' | 'chevron-down' | 'trash-outline' | 'close';

type IconButtonProps = {
  icon: IconButtonIcon;
  /** Etiqueta accesible: describe la acción y la fila (p. ej. «Subir la opción 2»). */
  label: string;
  disabled?: boolean;
  onPress: () => void;
  /** Tamaño del ícono; el área táctil se mantiene en `Layout.minTouchTarget`. */
  size?: number;
};

/** Botón de ícono del backoffice: foco visible, hover solo cuando está habilitado (F5/F6). */
export function IconButton({ icon, label, disabled = false, onPress, size = 18 }: IconButtonProps) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      {...focusProps}
      style={({ hovered }) => [styles.icon, hovered && !disabled && styles.iconHover, ringStyle, disabled && styles.off]}
    >
      <Ionicons name={icon} size={size} color={Colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: { width: Layout.minTouchTarget, height: Layout.minTouchTarget, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  iconHover: { backgroundColor: Colors.subtle },
  off: { opacity: 0.3 },
});
